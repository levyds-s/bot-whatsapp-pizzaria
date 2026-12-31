// Histórico do app Conversas, sem prazo para apagar. A mesma classe tem dois usos:
//  - 'loja': o texto de todas as conversas, a busca e quanto espaço os arquivos ocupam;
//  - o nome da conversa: os áudios, fotos e documentos daquele cliente. A Meta só guarda por 7 dias.
import { DurableObject } from 'cloudflare:workers';
import { baixar } from './whatsapp.js';

const PAGINA = 40, ANTERIORES = 3, MAX_ANTERIORES = 60;
const MAX_ARQUIVO = 16 * 1024 * 1024, PEDACO = 1024 * 1024;
// O plano grátis tem 5 GB para tudo, inclusive o bot. Se os arquivos enchessem, o bot pararia.
const MAX_TOTAL = 4 * 1024 ** 3;
const DESISTIR = 7 * 86400_000;

export const simples = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export class Historico extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS conversas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, inicio INTEGER NOT NULL, busca TEXT NOT NULL, dados TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS conversas_nome ON conversas (nome, inicio);
      CREATE INDEX IF NOT EXISTS conversas_inicio ON conversas (inicio);
      CREATE TABLE IF NOT EXISTS clientes (nome TEXT PRIMARY KEY, ultima INTEGER NOT NULL, id TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS clientes_ultima ON clientes (ultima);
      CREATE TABLE IF NOT EXISTS uso (nome TEXT PRIMARY KEY, bytes INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS arquivos (id TEXT PRIMARY KEY, midia TEXT NOT NULL, tipo TEXT NOT NULL, desde INTEGER NOT NULL, vezes INTEGER NOT NULL, estado TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pedacos (id TEXT NOT NULL, n INTEGER NOT NULL, dados BLOB NOT NULL, PRIMARY KEY (id, n));`);
  }

  // ---- 'loja': conversas ----

  /** v: a cópia da conversa, com "hid" (o id dela), "nome", "inicio" e "ultima". A mesma conversa é atualizada. */
  async guardar(v) {
    const dados = JSON.stringify(v), antes = this.sql.exec('SELECT dados FROM conversas WHERE id = ?', v.hid).toArray()[0];
    if (antes?.dados === dados) return;
    const busca = simples([v.pedido?.cliente, v.fone, v.cadastro, v.pedido?.endereco, ...v.msgs.map(m => m.texto)].join('\n'));
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO conversas (id, nome, inicio, busca, dados) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET busca = ?4, dados = ?5', v.hid, v.nome, v.inicio, busca, dados);
      this.sql.exec('INSERT INTO clientes (nome, ultima, id) VALUES (?1, ?2, ?3) ON CONFLICT (nome) DO UPDATE SET ultima = ?2, id = ?3 WHERE ?2 >= ultima AND (?2 <> ultima OR ?3 <> id)', v.nome, v.ultima, v.hid);
    });
  }

  /** Um item por cliente, com a conversa mais nova dele. Com q, só quem falou aquilo; "achada" diz em qual conversa. */
  async listar({ antes, q }) {
    const ate = antes > 0 ? antes : Number.MAX_SAFE_INTEGER, texto = simples(q).trim(), numeros = texto.replace(/[^\d]/g, '');
    const fone = numeros.length > 3 && !/[a-z]/.test(texto) ? numeros : texto;
    const linhas = texto
      ? this.sql.exec('SELECT nome, MAX(inicio) AS cursor FROM conversas WHERE instr(busca, ?) > 0 OR instr(busca, ?) > 0 GROUP BY nome HAVING MAX(inicio) < ? ORDER BY cursor DESC LIMIT ?', texto, fone, ate, PAGINA + 1).toArray()
      : this.sql.exec('SELECT nome, ultima AS cursor FROM clientes WHERE ultima < ? ORDER BY ultima DESC LIMIT ?', ate, PAGINA + 1).toArray();
    const pagina = linhas.slice(0, PAGINA), lista = [];
    for (const l of pagina) {
      const c = this.sql.exec('SELECT c.dados FROM clientes k JOIN conversas c ON c.id = k.id WHERE k.nome = ?', l.nome).toArray()[0];
      if (c) lista.push({ ...JSON.parse(c.dados), ...(texto && { achada: l.cursor }) });
    }
    return { lista, proxima: linhas.length > PAGINA ? pagina.at(-1).cursor : 0, cheio: this.#total() >= MAX_TOTAL * 0.85 };
  }

  /** Quem conversou entre "de" e "ate": um item por cliente, com a última conversa dele naquele período. */
  async doDia({ de, ate }) {
    const lista = new Map();
    // Uma conversa acaba depois de 6 horas parada: a que chegou até aqui começou no máximo poucos dias antes.
    for (const l of this.sql.exec('SELECT dados FROM conversas WHERE inicio >= ? AND inicio < ? ORDER BY inicio', de - 3 * 86400_000, ate)) {
      const c = JSON.parse(l.dados);
      if (c.msgs.some(m => m.hora >= de && m.hora < ate)) lista.set(c.nome, c);
    }
    return { lista: [...lista.values()] };
  }

  /** Conversas do cliente que começaram antes de "antes", da mais nova para a mais velha. Com "ate", todas até lá. */
  async anteriores({ nome, antes, ate }) {
    const limite = ate > 0 ? MAX_ANTERIORES : ANTERIORES;
    const linhas = this.sql.exec('SELECT inicio, dados FROM conversas WHERE nome = ? AND inicio < ? ORDER BY inicio DESC LIMIT ?', nome, antes, limite + 1).toArray();
    const lista = linhas.slice(0, limite).filter((l, i) => !(ate > 0) || l.inicio >= ate || i < ANTERIORES);
    return { lista: lista.map(l => JSON.parse(l.dados)), mais: linhas.length > lista.length };
  }

  /** O último pedido que a equipe confirmou para este cliente, para "quero o de sempre". */
  async ultimoPedido(nome) {
    for (const l of this.sql.exec('SELECT dados FROM conversas WHERE nome = ? ORDER BY inicio DESC LIMIT 20', nome)) {
      const c = JSON.parse(l.dados);
      if ((c.confirmado || c.estado === 'cozinha') && c.pedido?.itens?.length) return c.pedido;
    }
    return null;
  }

  async apagar(nome) {
    this.ctx.storage.transactionSync(() => { for (const t of ['conversas', 'clientes', 'uso']) this.sql.exec(`DELETE FROM ${t} WHERE nome = ?`, nome); });
  }

  #total() { return this.sql.exec('SELECT COALESCE(SUM(bytes), 0) AS b FROM uso').one().b; }
  /** Reserva espaço para um arquivo. false = passou do limite. */
  async reservar(nome, bytes) {
    if (this.#total() + bytes > MAX_TOTAL) return false;
    this.sql.exec('INSERT INTO uso (nome, bytes) VALUES (?1, ?2) ON CONFLICT (nome) DO UPDATE SET bytes = bytes + ?2', nome, bytes);
    return true;
  }

  // ---- Por cliente: arquivos ----

  /** Anota o arquivo e baixa em seguida, sem segurar o bot. Se a Meta falhar, tenta de novo por 7 dias. */
  async guardarArquivo({ id, nome, midia, tipo }) {
    await this.ctx.storage.put('nome', nome);
    this.sql.exec("INSERT OR IGNORE INTO arquivos (id, midia, tipo, desde, vezes, estado) VALUES (?, ?, ?, ?, 0, 'falta')", id, midia, tipo, Date.now());
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 1000);
  }

  async alarm() {
    let vezes = 0, falta = false;
    for (const a of this.sql.exec("SELECT * FROM arquivos WHERE estado = 'falta'").toArray()) {
      if (await this.#baixar(a)) continue;
      falta = true; vezes = Math.max(vezes, a.vezes + 1);
    }
    if (falta) await this.ctx.storage.setAlarm(Date.now() + Math.min(6 * 3600_000, 60_000 * 4 ** Math.min(vezes - 1, 5)));
  }

  /** true = resolvido (guardado, ou não adianta mais tentar). */
  async #baixar(a) {
    const estado = e => this.sql.exec('UPDATE arquivos SET estado = ? WHERE id = ?', e, a.id);
    let b;
    try { b = await baixar(this.env, a.midia, MAX_ARQUIVO); }
    catch (e) {
      console.error('Arquivo não guardado:', e.message);
      if (e.message === 'mídia grande demais' || Date.now() - a.desde > DESISTIR) { estado('perdido'); return true; }
      this.sql.exec('UPDATE arquivos SET vezes = vezes + 1 WHERE id = ?', a.id);
      return false;
    }
    const existe = () => this.sql.exec("SELECT 1 FROM arquivos WHERE id = ? AND estado = 'falta'", a.id).toArray().length > 0;
    if (!existe()) return true; // guardado por outra chamada, ou apagado enquanto baixava
    if (!(await this.env.HISTORICO.getByName('loja').reservar(await this.ctx.storage.get('nome'), b.byteLength))) { console.error('Sem espaço para arquivos'); estado('sem espaço'); return true; }
    if (!existe()) return true;
    this.ctx.storage.transactionSync(() => {
      for (let i = 0; i * PEDACO < b.byteLength; i++) this.sql.exec('INSERT OR REPLACE INTO pedacos (id, n, dados) VALUES (?, ?, ?)', a.id, i, b.slice(i * PEDACO, (i + 1) * PEDACO));
      estado('guardado');
    });
    return true;
  }

  /** { tipo, dados } ou null. Se ainda não foi baixado, baixa agora. */
  async ler(id) {
    const a = this.sql.exec('SELECT * FROM arquivos WHERE id = ?', id).toArray()[0];
    if (!a) return null;
    if (a.estado === 'falta') await this.#baixar(a);
    const partes = this.sql.exec('SELECT dados FROM pedacos WHERE id = ? ORDER BY n', id).toArray().map(p => new Uint8Array(p.dados));
    if (!partes.length) return null;
    const dados = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
    let i = 0;
    for (const p of partes) { dados.set(p, i); i += p.length; }
    return { tipo: a.tipo, dados };
  }

  async limpar() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.delete('nome');
    this.ctx.storage.transactionSync(() => { this.sql.exec('DELETE FROM pedacos'); this.sql.exec('DELETE FROM arquivos'); });
  }
}

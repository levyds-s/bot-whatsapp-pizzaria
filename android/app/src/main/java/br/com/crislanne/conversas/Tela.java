package br.com.crislanne.conversas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/** O app Conversas dentro de um aplicativo. A tela vem do serviço: o que muda lá muda aqui sem outro APK. */
public class Tela extends Activity {
    private static final Uri ENDERECO = Uri.parse(BuildConfig.ENDERECO);

    // Este navegador não tem a folha de compartilhar que a página usa para abrir PDF. Quem abre é o aplicativo.
    private static final String COMPARTILHAR = "navigator.canShare = () => true;"
            + "navigator.share = ({ files: [f] }) => new Promise((ok, erro) => { const r = new FileReader();"
            + "r.onload = () => { Aparelho.abrir(f.name, f.type, r.result.slice(r.result.indexOf(',') + 1)); ok(); };"
            + "r.onerror = () => erro(r.error); r.readAsDataURL(f); });";

    private WebView pagina;
    private View semConexao;
    private boolean falhou;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        FrameLayout tudo = new FrameLayout(this);
        pagina = new WebView(this);
        pagina.setBackgroundColor(getColor(R.color.fundo));
        WebSettings s = pagina.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(pagina, false);
        pagina.addJavascriptInterface(new Aparelho(), "Aparelho");
        pagina.setWebViewClient(new Navegacao());
        semConexao = avisoSemConexao();
        tudo.addView(pagina);
        tudo.addView(semConexao);
        setContentView(tudo);
        if (guardado == null || pagina.restoreState(guardado) == null) pagina.loadUrl(BuildConfig.ENDERECO);
    }

    private View avisoSemConexao() {
        int espaco = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout caixa = new LinearLayout(this);
        caixa.setOrientation(LinearLayout.VERTICAL);
        caixa.setGravity(Gravity.CENTER);
        caixa.setPadding(espaco, espaco, espaco, espaco);
        caixa.setBackgroundColor(getColor(R.color.fundo));
        TextView texto = new TextView(this);
        texto.setText("Sem conexão. Confira a internet deste aparelho.");
        texto.setTextSize(17);
        texto.setGravity(Gravity.CENTER);
        texto.setPadding(0, 0, 0, espaco);
        Button botao = new Button(this);
        botao.setText("Tentar de novo");
        botao.setAllCaps(false);
        botao.setOnClickListener(v -> pagina.loadUrl(BuildConfig.ENDERECO));
        caixa.addView(texto);
        caixa.addView(botao, new LinearLayout.LayoutParams(-2, -2));
        caixa.setVisibility(View.GONE);
        return caixa;
    }

    private static boolean nossa(Uri u) {
        return ENDERECO.getScheme().equals(u.getScheme()) && ENDERECO.getAuthority().equals(u.getAuthority());
    }

    private class Navegacao extends WebViewClient {
        /** Só o app Conversas abre aqui dentro. Qualquer outro endereço vai para o navegador do celular. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (nossa(r.getUrl())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* sem navegador */ }
            return true;
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap icone) { falhou = false; }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) { falhou = true; semConexao.setVisibility(View.VISIBLE); }
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (falhou) return;
            semConexao.setVisibility(View.GONE);
            v.evaluateJavascript(COMPARTILHAR, null);
        }

        /** O Android encerra a página para liberar memória: abre de novo em vez de fechar o app. */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    }

    private class Aparelho {
        @JavascriptInterface
        public void abrir(String nome, String tipo, String dados) {
            try {
                File pasta = new File(getCacheDir(), "recebidos");
                File[] velhos = pasta.listFiles();
                if (velhos != null) for (File f : velhos) f.delete(); // comprovante de cliente não fica guardado
                pasta.mkdirs();
                File arquivo = new File(pasta, nome.replaceAll("[^\\w.-]", "_"));
                try (FileOutputStream saida = new FileOutputStream(arquivo)) { saida.write(Base64.decode(dados, Base64.DEFAULT)); }
                Uri uri = FileProvider.getUriForFile(Tela.this, getPackageName() + ".arquivos", arquivo);
                Intent ver = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo.isEmpty() ? "application/octet-stream" : tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> {
                    try { startActivity(ver); } catch (ActivityNotFoundException e) { avisar("Este celular não tem um app que abra este arquivo."); }
                });
            } catch (IOException | IllegalArgumentException e) { avisar("O arquivo não abriu."); }
        }
    }

    private void avisar(String texto) { runOnUiThread(() -> Toast.makeText(this, texto, Toast.LENGTH_LONG).show()); }

    /** Voltar fecha a conversa aberta; na lista, sai do app sem encerrar. */
    @Override
    public void onBackPressed() {
        if (semConexao.getVisibility() != View.VISIBLE && pagina.canGoBack()) pagina.goBack(); else moveTaskToBack(true);
    }

    @Override
    protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); pagina.saveState(b); }
    @Override
    protected void onPause() { super.onPause(); pagina.onPause(); CookieManager.getInstance().flush(); }
    @Override
    protected void onResume() { super.onResume(); pagina.onResume(); }
    @Override
    protected void onDestroy() { pagina.destroy(); super.onDestroy(); }
}

// Teste curto do Plantão. Nenhum dado sai do aparelho, salvo o arquivo cifrado que o próprio usuário envia.
const $ = (i) => document.getElementById(i), te = new TextEncoder(), td = new TextDecoder();
const VOLTAS = 600000;
let banco, chave = null, estado = null, protegido = null;

const pedido = (r) => new Promise((ok, ruim) => { r.onsuccess = () => ok(r.result); r.onerror = () => ruim(r.error); });
function abrir() {
  const r = indexedDB.open("plantao", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("ajustes"); r.result.createObjectStore("fichas", { autoIncrement: true }); };
  return pedido(r);
}
const ler = (t, c) => pedido(banco.transaction(t).objectStore(t)[c === undefined ? "getAll" : "get"](c));
// "strict": a gravação só é dada como feita depois de ir para o armazenamento do aparelho.
const gravar = (t, v, c) => new Promise((ok, ruim) => { const x = banco.transaction(t, "readwrite", { durability: "strict" }); x.objectStore(t).put(v, c); x.oncomplete = ok; x.onerror = x.onabort = () => ruim(x.error); });

async function derivar(senha, sal) {
  const base = await crypto.subtle.importKey("raw", te.encode(senha), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: VOLTAS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function cifrar(k, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, dados: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify(obj)))) };
}
const decifrar = async (k, x) => JSON.parse(td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: x.iv }, k, x.dados)));

const diz = (t, erro) => { $("msg").textContent = t; $("msg").className = erro ? "erro" : ""; };
const hora = (t) => new Date(t).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });
const item = (t) => { const l = document.createElement("li"); l.textContent = t; return l; };

async function mostrar() {
  const cifradas = await ler("fichas"), fs = [];
  for (const c of cifradas) fs.push(await decifrar(chave, c));
  $("total").textContent = fs.length;
  $("lista").replaceChildren(...fs.toReversed().map((f) => item(`${f.nome}. ${f.local ? f.local + ". " : ""}Guardada em ${hora(f.em)}, ${f.rede ? "com" : "sem"} internet.`)));
  $("enviar").disabled = !fs.length;
}

async function resultado() {
  const u = navigator.userAgentData, v = u ? await u.getHighEntropyValues(["model", "platformVersion", "fullVersionList"]).catch(() => null) : null;
  const n = (await ler("fichas")).length, sw = !!navigator.serviceWorker?.controller || !!(await navigator.serviceWorker?.getRegistration())?.active;
  $("resultado").replaceChildren(...[
    `Instalado e aberto pelo ícone: ${matchMedia("(display-mode: standalone)").matches ? "sim" : "não"}`,
    `Pronto para abrir sem internet: ${sw ? "sim" : "ainda não"}`,
    `Armazenamento protegido pelo Chrome: ${protegido === null ? "ainda não pedido" : protegido ? "aceito" : "não aceito"}`,
    `Fichas no aparelho: ${n}`,
    `Aberto agora em: ${hora(Date.now())}`,
    v ? `Aparelho: ${v.model || "modelo não informado"}, ${v.platform} ${v.platformVersion}. Chrome ${v.fullVersionList?.find((b) => /Chrom/.test(b.brand))?.version ?? "sem versão"}` : `Navegador: ${navigator.userAgent}`,
  ].map(item));
}

const rede = () => { $("rede").textContent = navigator.onLine ? "Com internet" : "Sem internet"; };

function telaSenha() {
  $("titulo-senha").textContent = estado ? "Digite a senha" : "Crie uma senha para este teste";
  $("texto-senha").textContent = estado ? "Há fichas neste aparelho, protegidas pela senha que você criou." : "Use 8 caracteres ou mais. Sem ela, ninguém abre as fichas, nem o app. Não repita uma senha que você já usa.";
  $("l-repete").hidden = !!estado;
  $("repete").required = !estado;
}

$("f-senha").onsubmit = async (e) => {
  e.preventDefault();
  const s = $("senha").value;
  if (!estado && s !== $("repete").value) return diz("As duas senhas são diferentes.", true);
  diz("Abrindo…");
  try {
    if (estado) {
      const k = await derivar(s, estado.sal);
      try { await decifrar(k, estado.prova); } catch { return diz("Senha errada.", true); }
      chave = k;
    } else {
      const sal = crypto.getRandomValues(new Uint8Array(16)), k = await derivar(s, sal);
      const novo = { sal, prova: await cifrar(k, "plantao") };
      await gravar("ajustes", novo, "senha");
      estado = novo; chave = k;
    }
    protegido = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
    $("f-senha").reset(); $("entrar").hidden = true; $("ficha").hidden = false; diz("");
    await mostrar(); await resultado();
  } catch { diz("Não foi possível abrir neste navegador.", true); }
};

$("f-ficha").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const d = Object.fromEntries(new FormData(e.target));
    await gravar("fichas", await cifrar(chave, { ...d, em: Date.now(), rede: navigator.onLine }));
    e.target.reset(); await mostrar(); await resultado(); diz("Ficha guardada no aparelho.");
  } catch { diz("A ficha não foi guardada. Tente de novo.", true); }
};

$("enviar").onclick = async () => {
  const b64 = (u) => btoa(Array.from(u, (b) => String.fromCharCode(b)).join(""));
  const fs = (await ler("fichas")).map((c) => ({ iv: b64(c.iv), dados: b64(c.dados) }));
  // O Chrome só deixa compartilhar extensões conhecidas. O conteúdo vai cifrado dentro do .txt.
  const f = new File([JSON.stringify({ tipo: "teste-plantao", sal: b64(estado.sal), voltas: VOLTAS, fichas: fs })], "teste-plantao.txt", { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return diz("Arquivo cifrado entregue ao Android."); }
  } catch (x) { if (x.name === "AbortError") return diz("Envio cancelado."); }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  diz("Este navegador não compartilha arquivos. O arquivo cifrado foi salvo em Downloads.");
};

addEventListener("online", rede); addEventListener("offline", rede); rede();
try {
  banco = await abrir();
  estado = (await ler("ajustes", "senha")) ?? null;
  protegido = (await navigator.storage?.persisted?.()) || null;
  telaSenha(); await resultado();
} catch { diz("Este navegador não permite guardar dados. Abra pelo Chrome, fora da aba anônima.", true); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(resultado).catch(() => diz("O modo sem internet não pôde ser preparado.", true));

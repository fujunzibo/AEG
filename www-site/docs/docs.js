const LANGS = {
  zh: { html: "zh-CN", dir: "ltr", title: "Aegis 说明文档", copied: "已复制", copyFailed: "复制失败" },
  en: { html: "en", dir: "ltr", title: "Aegis Documentation", copied: "Copied", copyFailed: "Copy failed" },
  fr: { html: "fr", dir: "ltr", title: "Documentation Aegis", copied: "Copié", copyFailed: "Échec de la copie" },
  ja: { html: "ja", dir: "ltr", title: "Aegis 説明ドキュメント", copied: "コピーしました", copyFailed: "コピーに失敗しました" },
  ko: { html: "ko", dir: "ltr", title: "Aegis 설명 문서", copied: "복사됨", copyFailed: "복사 실패" },
  de: { html: "de", dir: "ltr", title: "Aegis-Dokumentation", copied: "Kopiert", copyFailed: "Kopieren fehlgeschlagen" },
  ar: { html: "ar", dir: "rtl", title: "وثائق Aegis", copied: "تم النسخ", copyFailed: "فشل النسخ" }
};

function normalizeLang(value) {
  if (!value) return "";
  const code = String(value).trim().toLowerCase().split("-")[0];
  return LANGS[code] ? code : "";
}

function initialLang() {
  return normalizeLang(localStorage.getItem("docs-lang"))
    || normalizeLang(localStorage.getItem("i18nextLng"))
    || normalizeLang(localStorage.getItem("lang"))
    || "zh";
}

let lang = initialLang();

function applyLang(next) {
  const code = normalizeLang(next) || "zh";
  const meta = LANGS[code];
  lang = code;
  localStorage.setItem("docs-lang", lang);
  document.documentElement.lang = meta.html;
  document.documentElement.dir = meta.dir;
  document.body.dir = meta.dir;
  document.querySelectorAll("[data-lang-block]").forEach((block) => {
    block.hidden = block.getAttribute("data-lang-block") !== lang;
  });
  document.querySelectorAll("[data-set-lang]").forEach((button) => {
    button.classList.toggle("active", button.getAttribute("data-set-lang") === lang);
  });
  document.title = meta.title;
}

document.querySelectorAll("[data-set-lang]").forEach((button) => {
  button.addEventListener("click", () => applyLang(button.getAttribute("data-set-lang")));
});

function copyText(value) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).catch(() => copyTextFallback(value));
  }
  return copyTextFallback(value);
}

function copyTextFallback(value) {
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  const ok = document.execCommand("copy");
  field.remove();
  if (!ok) return Promise.reject(new Error("copy"));
  return Promise.resolve();
}

document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    const value = button.getAttribute("data-copy") || "";
    const original = button.textContent;
    const meta = LANGS[lang] || LANGS.zh;
    try {
      await copyText(value);
      button.textContent = meta.copied;
      setTimeout(() => { button.textContent = original; }, 1200);
    } catch (_error) {
      button.textContent = meta.copyFailed;
    }
  });
});

applyLang(lang);

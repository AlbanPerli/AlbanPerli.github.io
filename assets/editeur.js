/* Éditeur du support de formation Nabla
   - Mode « Modifier » : chaque diapositive devient éditable dans le navigateur.
   - « Enregistrer » (ou Cmd/Ctrl+S) : réécrit le fichier HTML depuis le navigateur (Chrome / Edge),
     ou télécharge la page modifiée (autres navigateurs). Aucun serveur : les pages sont statiques.
   - « Exporter en PDF » : impression du navigateur, une diapositive par page (16:9).
   Tout ce que ce script ajoute à la page porte l'attribut data-ui et n'est jamais enregistré. */
(function () {
  "use strict";

  const BASE_ASSETS = new URL(".", document.currentScript.src).href;
  const LECTURE_SEULE = document.body.dataset.lecture === "seule";
  let enEdition = false;
  let modifie = false;
  let courante = null;

  const MODELES = {
    standard: `<section class="diapo"><h2>Titre de la diapositive</h2><div class="corps"><p>Votre texte…</p><ul><li>Point 1</li><li>Point 2</li></ul></div></section>`,
    colonnes: `<section class="diapo"><h2>Titre de la diapositive</h2><div class="corps grille-2"><div><h3>Colonne 1</h3><p>Texte…</p></div><div><h3>Colonne 2</h3><div class="prompt">Votre prompt…</div></div></div></section>`,
    section: `<section class="diapo section"><p class="kicker">Rubrique</p><p class="enonce">Une phrase <b>clé</b> à retenir…</p><p class="detail">Précision facultative.</p></section>`,
    exercice: `<section class="diapo exercice"><h2>Exercice <span class="niveau n1">● Débutant</span> <span class="duree">20 min</span></h2><div class="corps"><p class="consigne">Consigne de l'exercice…</p><ol><li>Étape 1</li><li>Étape 2</li></ol><p class="livrable">Ce que le participant doit produire.</p></div></section>`,
  };

  /* ---------- utilitaires ---------- */
  const el = (tag, attrs = {}, html = "") => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.setAttribute("data-ui", "");
    if (html) n.innerHTML = html;
    return n;
  };
  const diapos = () => Array.from(document.querySelectorAll("main.support > .diapo"));

  function toast(msg, duree = 2600) {
    const t = el("div", { class: "toast" });
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), duree);
  }

  function marquerModifie(oui = true) {
    modifie = oui;
    const etat = document.querySelector(".barre .etat");
    if (etat) {
      etat.textContent = oui ? "Modifications non enregistrées" : (enEdition ? "Mode édition" : "");
      etat.classList.toggle("modifie", oui);
    }
  }

  /* ---------- pieds de page et numérotation ---------- */
  function numeroter() {
    document.querySelectorAll(".diapo > .pied").forEach((p) => p.remove());
    const liste = diapos();
    liste.forEach((d, i) => {
      const module = d.dataset.module || document.body.dataset.module || "";
      const pied = el("div", { class: "pied", contenteditable: "false" },
        `<span class="marque"><img src="${BASE_ASSETS}triangle-nabla.png" alt=""> nabla · ${module}</span><span>${i + 1} / ${liste.length}</span>`);
      d.appendChild(pied);
    });
    verifierDebordements();
  }

  /* Signale (en mode édition) les diapositives dont le contenu dépasse le pied de page */
  function verifierDebordements() {
    diapos().forEach((d) => {
      if (d.classList.contains("couverture") || d.classList.contains("section")) return d.classList.remove("deborde");
      const pied = d.querySelector(".pied");
      const limite = pied ? pied.getBoundingClientRect().top : d.getBoundingClientRect().bottom;
      let bas = 0;
      d.querySelectorAll(".corps *, .corps, h2").forEach((n) => {
        if (n.closest(".pied")) return;
        const r = n.getBoundingClientRect();
        if (r.height > 0) bas = Math.max(bas, r.bottom);
      });
      d.classList.toggle("deborde", bas > limite + 1);
    });
  }

  /* ---------- HTML propre à enregistrer ---------- */
  function htmlPropre() {
    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll("[data-ui]").forEach((n) => n.remove());
    clone.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
    clone.querySelectorAll("[spellcheck]").forEach((n) => n.removeAttribute("spellcheck"));
    const body = clone.querySelector("body");
    body.classList.remove("mode-edition", "clair");
    clone.querySelectorAll(".diapo").forEach((d) => d.classList.remove("courante", "deborde"));
    clone.querySelectorAll('[class=""]').forEach((n) => n.removeAttribute("class"));
    // Les blancs situés après </body> sont rapatriés dans <body> par le navigateur : on les retire
    while (body.lastChild && body.lastChild.nodeType === Node.TEXT_NODE && !body.lastChild.textContent.trim()) body.lastChild.remove();
    body.appendChild(document.createTextNode("\n"));
    return "<!DOCTYPE html>\n" + clone.outerHTML + "\n";
  }

  /* Enregistrement 100 % navigateur, sans serveur :
     - Chrome / Edge : la page demande une fois où enregistrer (choisir le fichier .html lui-même pour le remplacer),
       puis les enregistrements suivants réécrivent ce fichier directement ;
     - autres navigateurs : téléchargement de la page modifiée, à placer à la place de l'original. */
  let fichierCible = null;

  async function enregistrer() {
    if (LECTURE_SEULE) return;
    const html = htmlPropre();
    const nom = decodeURIComponent(location.pathname).split("/").pop() || "support.html";
    if (window.showSaveFilePicker) {
      try {
        if (!fichierCible) {
          toast(`Choisissez le fichier « ${nom} » (dans le dossier de cette page) pour le remplacer.`, 5000);
          fichierCible = await window.showSaveFilePicker({
            suggestedName: nom,
            types: [{ description: "Page HTML", accept: { "text/html": [".html"] } }],
          });
        }
        const flux = await fichierCible.createWritable();
        await flux.write(html);
        await flux.close();
        marquerModifie(false);
        toast("Enregistré dans " + fichierCible.name);
        return;
      } catch (e) {
        if (e.name === "AbortError") return; // l'utilisateur a annulé
        fichierCible = null;
        toast("Enregistrement direct impossible (" + e.message + ") : téléchargement d'une copie.", 4000);
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = nom;
    a.click();
    URL.revokeObjectURL(a.href);
    marquerModifie(false);
    toast("Page téléchargée : remplacez l'original par ce fichier.", 4000);
  }

  /* ---------- mode édition ---------- */
  function basculerEdition() {
    enEdition = !enEdition;
    document.body.classList.toggle("mode-edition", enEdition);
    diapos().forEach((d) => {
      if (enEdition) { d.setAttribute("contenteditable", "true"); d.setAttribute("spellcheck", "true"); }
      else { d.removeAttribute("contenteditable"); d.removeAttribute("spellcheck"); d.classList.remove("courante"); }
    });
    const b = document.querySelector('[data-action="edition"]');
    b.textContent = enEdition ? "Terminer" : "Modifier";
    b.classList.toggle("actif", enEdition);
    marquerModifie(modifie);
    verifierDebordements();
  }

  function definirCourante(d) {
    if (courante) courante.classList.remove("courante");
    courante = d;
    if (d) d.classList.add("courante");
  }

  function exigerCourante() {
    if (!courante) { toast("Cliquez d'abord dans une diapositive."); return false; }
    return true;
  }

  function apresStructure() {
    if (enEdition) diapos().forEach((d) => d.setAttribute("contenteditable", "true"));
    numeroter();
    marquerModifie(true);
  }

  function ajouterDiapo(type) {
    const tmp = document.createElement("div");
    tmp.innerHTML = MODELES[type];
    const nouvelle = tmp.firstElementChild;
    const main = document.querySelector("main.support");
    if (courante) courante.after(nouvelle); else main.appendChild(nouvelle);
    definirCourante(nouvelle);
    apresStructure();
    nouvelle.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function dupliquer() {
    if (!exigerCourante()) return;
    const copie = courante.cloneNode(true);
    copie.querySelectorAll("[data-ui]").forEach((n) => n.remove());
    copie.classList.remove("courante");
    courante.after(copie);
    definirCourante(copie);
    apresStructure();
  }

  function deplacer(sens) {
    if (!exigerCourante()) return;
    const voisin = sens < 0 ? courante.previousElementSibling : courante.nextElementSibling;
    if (!voisin || !voisin.classList.contains("diapo")) return;
    if (sens < 0) voisin.before(courante); else voisin.after(courante);
    apresStructure();
    courante.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function supprimer() {
    if (!exigerCourante()) return;
    if (!confirm("Supprimer cette diapositive ? (tant que vous n'avez pas enregistré, rechargez la page pour annuler)")) return;
    const suivante = courante.nextElementSibling || courante.previousElementSibling;
    courante.remove();
    courante = null;
    if (suivante && suivante.classList.contains("diapo")) definirCourante(suivante);
    apresStructure();
  }

  function entourer(tag, classe) {
    const sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return toast("Sélectionnez d'abord du texte.");
    const range = sel.getRangeAt(0);
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    try { range.surroundContents(n); }
    catch { n.appendChild(range.extractContents()); range.insertNode(n); }
    marquerModifie(true);
  }

  function insererImage(fichier) {
    if (!fichier || !fichier.type.startsWith("image/")) return;
    if (fichier.size > 4 * 1024 * 1024) return toast("Image trop lourde (4 Mo maximum).");
    const lecteur = new FileReader();
    lecteur.onload = () => {
      document.execCommand("insertHTML", false, `<img src="${lecteur.result}" alt="" class="image-inseree">`);
      marquerModifie(true);
      setTimeout(verifierDebordements, 50);
    };
    lecteur.readAsDataURL(fichier);
  }

  /* ---------- barre d'outils ---------- */
  function construireBarre() {
    const dansSupports = /\/supports\//.test(location.pathname);
    const barre = el("div", { class: "barre" });
    barre.innerHTML = `
      <span class="titre-barre"><img src="${BASE_ASSETS}triangle-nabla.png" alt="">${document.title}</span>
      ${dansSupports ? '<a href="../index.html">← Sommaire</a>' : ""}
      ${LECTURE_SEULE ? "" : '<button data-action="edition">Modifier</button>'}
      <span class="groupe groupe-edition">
        <button data-action="gras" title="Gras"><b>G</b></button>
        <button data-action="italique" title="Italique"><i>I</i></button>
        <button data-action="cyan" title="Mettre en valeur (cyan)">Cyan</button>
        <button data-action="code" title="Code">&lt;/&gt;</button>
        <button data-action="liste" title="Liste à puces">• Liste</button>
        <button data-action="effacer" title="Retirer la mise en forme">Effacer</button>
        <button data-action="image" title="Insérer une image">Image</button>
        <span class="sep"></span>
        <select data-action="ajouter" title="Ajouter une diapositive après la diapositive courante">
          <option value="">+ Diapo…</option>
          <option value="standard">Standard</option>
          <option value="colonnes">Deux colonnes</option>
          <option value="section">Phrase clé / section</option>
          <option value="exercice">Exercice</option>
        </select>
        <button data-action="dupliquer" title="Dupliquer la diapositive courante">Dupliquer</button>
        <button data-action="monter" title="Monter">↑</button>
        <button data-action="descendre" title="Descendre">↓</button>
        <button data-action="supprimer" title="Supprimer la diapositive courante">Supprimer</button>
      </span>
      ${LECTURE_SEULE ? "" : '<button data-action="enregistrer" class="principal" title="Cmd/Ctrl + S">Enregistrer</button>'}
      <span class="sep"></span>
      <button data-action="clair" title="Fond clair (économie d'encre)">Version claire</button>
      <button data-action="pdf" title="Une diapositive par page — choisir « Enregistrer au format PDF »">Exporter en PDF</button>
      <span class="etat"></span>
      <input type="file" accept="image/*" hidden data-role="fichier-image">`;
    document.body.prepend(barre);

    // Garder la sélection dans la diapositive quand on clique sur un bouton
    barre.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
    barre.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const actions = {
        edition: basculerEdition,
        enregistrer,
        gras: () => { document.execCommand("bold"); marquerModifie(true); },
        italique: () => { document.execCommand("italic"); marquerModifie(true); },
        liste: () => { document.execCommand("insertUnorderedList"); marquerModifie(true); },
        effacer: () => { document.execCommand("removeFormat"); marquerModifie(true); },
        cyan: () => entourer("span", "cle"),
        code: () => entourer("code"),
        image: () => barre.querySelector('[data-role="fichier-image"]').click(),
        dupliquer, supprimer,
        monter: () => deplacer(-1),
        descendre: () => deplacer(1),
        clair: () => {
          const on = document.body.classList.toggle("clair");
          b.classList.toggle("actif", on);
          localStorage.setItem("nabla-clair", on ? "1" : "");
        },
        pdf: () => {
          toast("Dans la fenêtre d'impression : « Enregistrer au format PDF », marges « Aucune », arrière-plans activés.", 5000);
          setTimeout(() => window.print(), 400);
        },
      };
      if (actions[b.dataset.action]) actions[b.dataset.action]();
    });
    barre.querySelector('[data-action="ajouter"]').addEventListener("change", (e) => {
      if (e.target.value) ajouterDiapo(e.target.value);
      e.target.value = "";
    });
    barre.querySelector('[data-role="fichier-image"]').addEventListener("change", (e) => {
      insererImage(e.target.files[0]);
      e.target.value = "";
    });

    // Préférences d'affichage (non enregistrées dans le fichier) ; « ?clair » dans l'adresse force la version claire
    const parametres = new URLSearchParams(location.search);
    const clair = parametres.has("clair") || (!parametres.has("sombre") && localStorage.getItem("nabla-clair"));
    if (clair) { document.body.classList.add("clair"); barre.querySelector('[data-action="clair"]').classList.add("actif"); }
  }

  /* ---------- événements ---------- */
  function brancherEvenements() {
    const main = document.querySelector("main.support");
    let minuteur;
    main.addEventListener("input", () => {
      if (!enEdition) return;
      marquerModifie(true);
      clearTimeout(minuteur);
      minuteur = setTimeout(verifierDebordements, 300);
    });
    main.addEventListener("focusin", (e) => { if (enEdition) definirCourante(e.target.closest(".diapo")); });
    main.addEventListener("mousedown", (e) => { if (enEdition) definirCourante(e.target.closest(".diapo")); });

    // Coller : image → insérée ; texte → sans mise en forme parasite
    main.addEventListener("paste", (e) => {
      if (!enEdition) return;
      const items = Array.from(e.clipboardData.items || []);
      const image = items.find((i) => i.type.startsWith("image/"));
      e.preventDefault();
      if (image) return insererImage(image.getAsFile());
      document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    });

    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); enregistrer(); }
    });
    window.addEventListener("beforeunload", (e) => { if (modifie) { e.preventDefault(); e.returnValue = ""; } });
    window.addEventListener("resize", () => { clearTimeout(minuteur); minuteur = setTimeout(verifierDebordements, 300); });
    window.addEventListener("beforeprint", () => numeroter());
  }

  function demarrer() {
    construireBarre();
    numeroter();
    brancherEvenements();
    // Recalcul une fois les polices et images chargées
    window.addEventListener("load", verifierDebordements);
  }

  window.Nabla = { numeroter, verifierDebordements };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();

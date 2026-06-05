let historique = [];
let configurations = { 
    quantiteMlDefaut: 60, 
    nomBebe: "Raphaël",
    boutons: [] // Contiendra la liste de tes boutons personnalisés
};
let monGraphique = null; // Instance du graphique

// Liste des boutons par défaut (utilisée si aucune config n'existe encore)
const boutonsParDefaut = [
    { id: 1, nom: "Sein Gauche", emoji: "👈", section: "Repas", couleur: "bg-repas" },
    { id: 2, nom: "Sein Droit", emoji: "👉", section: "Repas", couleur: "bg-repas" },
    { id: 3, nom: "Inexium", emoji: "✨", section: "Traitement", couleur: "bg-traitement" },
    { id: 4, nom: "Vitamine D", emoji: "☀️", section: "Traitement", couleur: "bg-traitement" },
    { id: 5, nom: "Pipi", emoji: "💦", section: "Soin", couleur: "bg-soin" },
    { id: 6, nom: "Caca", emoji: "💩", section: "Soin", couleur: "bg-soin" },
    { id: 7, nom: "Bain", emoji: "🛁", section: "Soin", couleur: "bg-soin" }
];

// ─── Envoi des données vers Firebase ─────────────────────────────────────────
async function sauvegarderDonneesEnLigne() {
    afficherStatutSynchro("Synchro...");
    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, setDoc } = window.firestoreFunctions;
            const docRef = doc(window.db, "journal", "raphael");
            
            await setDoc(docRef, { configurations, historique }, { merge: true });
            afficherStatutSynchro("À jour ✓");
        }
    } catch (e) {
        console.error("Erreur de sauvegarde Firestore: ", e);
        afficherStatutSynchro("⚠️ Erreur synchro");
    }
}

// ─── Initialisation et Écoute en Temps Réel ──────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
    remettreHeureActuelle();
    setTimeout(() => {
        initialiserAppTempsReel();
    }, 500);
    bloquerZoomTactile();
    desactiverZoomDoubleTap();
});

function initialiserAppTempsReel() {
    afficherStatutSynchro("Connexion...");

    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, onSnapshot } = window.firestoreFunctions;
            const docRef = doc(window.db, "journal", "raphael");

            onSnapshot(docRef, (docSnap) => {
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    
                    configurations = data.configurations || { quantiteMlDefaut: 60, nomBebe: "Raphaël" };
                    if (!configurations.boutons || configurations.boutons.length === 0) {
                        configurations.boutons = [...boutonsParDefaut];
                    }
                    
                    historique = data.historique || [];

                    trierHistoriqueChronologique();
                    _appliquerConfig();
                    mettreAJourInterface();
                    genererBoutonsDynamiques(); 
                    genererListeGestionBoutons(); 
                    afficherStatutSynchro("À jour ✓");
                    
                    if (document.getElementById('ecran-stats').classList.contains('active')) {
                        genererGraphiqueBiberons();
                    }
                    if (document.getElementById('ecran-historique').classList.contains('active')) {
                        genererVisuelHistorique();
                    }
                } else {
                    console.warn("Le document n'existe pas encore sur Firebase.");
                    configurations.boutons = [...boutonsParDefaut];
                    genererBoutonsDynamiques();
                    genererListeGestionBoutons();
                    afficherStatutSynchro("Première utilisation ?");
                }
            }, (erreur) => {
                console.error("Erreur écoute en direct: ", erreur);
                afficherStatutSynchro("⚠️ Erreur connexion");
            });
        }
    } catch (e) {
        console.error("Erreur initialisation: ", e);
        afficherStatutSynchro("⚠️ Erreur chargement");
    }
}

function _appliquerConfig() {
    document.getElementById('app-title').innerText = `Journal ${configurations.nomBebe}`;
    document.getElementById('input-ml-defaut').value = configurations.quantiteMlDefaut;
    genererOptionsRoueMl(configurations.quantiteMlDefaut);
}

// ─── Génération des boutons dynamiques de l'écran principal ──────────────────
function genererBoutonsDynamiques() {
    const zoneRepas = document.getElementById('zone-boutons-repas');
    const zoneTraitement = document.getElementById('zone-boutons-traitement');
    const zoneSoin = document.getElementById('zone-boutons-soin');

    if (!zoneRepas || !zoneTraitement || !zoneSoin) return;

    zoneRepas.innerHTML = '';
    zoneTraitement.innerHTML = '';
    zoneSoin.innerHTML = '';

    configurations.boutons.forEach(bouton => {
        const btnHtml = `
            <button type="button" class="btn-action-app" onclick="enregistrerAction('${bouton.section}', '${bouton.nom}')">
                <div class="icon-circle ${bouton.couleur}">${bouton.emoji}</div> ${bouton.nom}
            </button>
        `;

        if (bouton.section === 'Repas') {
            zoneRepas.innerHTML += btnHtml;
        } else if (bouton.section === 'Traitement') {
            zoneTraitement.innerHTML += btnHtml;
        } else if (bouton.section === 'Soin') {
            zoneSoin.innerHTML += btnHtml;
        }
    });
}

// ─── Gestion des boutons dans l'écran de Configuration ───────────────────────
function genererListeGestionBoutons() {
    const listeConfig = document.getElementById('liste-boutons-config');
    if (!listeConfig) return;

    listeConfig.innerHTML = '';

    if (!configurations.boutons || configurations.boutons.length === 0) {
        listeConfig.innerHTML = '<div style="text-align:center; color:var(--text-muted); font-size:0.85rem;">Aucun bouton personnalisé.</div>';
        return;
    }

    configurations.boutons.forEach(bouton => {
        let sectionLabel = bouton.section === 'Soin' ? 'Change & Soins' : bouton.section;
        
        listeConfig.innerHTML += `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: #f8fafc; border-radius: 14px; border: 1px solid #edf2f7;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div class="icon-circle ${bouton.couleur}" style="width:32px; height:32px; font-size:1rem; margin:0;">${bouton.emoji}</div>
                    <div>
                        <div style="font-weight: 600; font-size: 0.9rem; color:var(--text-main);">${bouton.nom}</div>
                        <div style="font-size: 0.75rem; color: var(--text-muted);">${sectionLabel}</div>
                    </div>
                </div>
                <button type="button" onclick="supprimerBoutonPersonnalise(${bouton.id})" style="background: none; border: none; font-size: 1.1rem; cursor: pointer; padding: 4px 8px;">🗑️</button>
            </div>
        `;
    });
}

async function ajouterBoutonPersonnalise() {
    const emojiInput = document.getElementById('add-btn-emoji').value.trim();
    const nomInput = document.getElementById('add-btn-nom').value.trim();
    const sectionInput = document.getElementById('add-btn-section').value;
    const couleurInput = document.getElementById('add-btn-couleur').value;

    if (!nomInput) {
        alert("Veuillez donner un nom au bouton.");
        return;
    }

    const nouveauBouton = {
        id: Date.now(), 
        nom: nomInput,
        emoji: emojiInput || "📝", 
        section: sectionInput,
        couleur: couleurInput
    };

    if (!configurations.boutons) configurations.boutons = [];
    configurations.boutons.push(nouveauBouton);
    
    document.getElementById('add-btn-emoji').value = '';
    document.getElementById('add-btn-nom').value = '';

    await sauvegarderDonneesEnLigne();
    afficherToast("Bouton créé avec succès !");
}

async function supprimerBoutonPersonnalise(id) {
    if (confirm("Supprimer ce bouton de ton écran principal ?")) {
        configurations.boutons = configurations.boutons.filter(b => b.id !== id);
        await sauvegarderDonneesEnLigne();
        afficherToast("Bouton supprimé");
    }
}

// ─── Outils de Tri ───────────────────────────────────────────────────────────
function trierHistoriqueChronologique() {
    historique.sort((a, b) => {
        const partsA = a.date.split('/');
        const partsB = b.date.split('/');
        const dateTimeA = new Date(`${partsA[2]}-${partsA[1]}-${partsA[0]}T${a.heure}:00`);
        const dateTimeB = new Date(`${partsB[2]}-${partsB[1]}-${partsB[0]}T${b.heure}:00`);
        return dateTimeB - dateTimeA;
    });
}

// ─── Actions Utilisateur ──────────────────────────────────────────────────────
async function sauvegarderConfig() {
    const nouvelleValeur = parseInt(document.getElementById('input-ml-defaut').value);
    if (!isNaN(nouvelleValeur)) {
        configurations.quantiteMlDefaut = nouvelleValeur;
        genererOptionsRoueMl(nouvelleValeur);
        await sauvegarderDonneesEnLigne();
        afficherToast("Configuration enregistrée");
    }
}

function genererOptionsRoueMl(valeurDefaut) {
    const select = document.getElementById('quantiteMl');
    if (!select) return;
    select.innerHTML = '';
    for (let ml = 0; ml <= 300; ml += 10) {
        const opt = document.createElement('option');
        opt.value = ml; opt.textContent = ml;
        if (ml === parseInt(valeurDefaut)) opt.selected = true;
        select.appendChild(opt);
    }
}

function remettreHeureActuelle() {
    const maintenant = new Date();
    const heures = String(maintenant.getHours()).padStart(2, '0');
    const minutes = String(maintenant.getMinutes()).padStart(2, '0');
    
    const champHeure = document.getElementById('heure-globale-custom');
    if (champHeure) {
        champHeure.value = `${heures}:${minutes}`;
    }
}

function enregistrerAction(type, detail) {
    let detailTexte = (type === 'Repas' && detail === 'Biberon')
        ? `Biberon (${document.getElementById('quantiteMl').value}ml)`
        : detail;

    const maintenant = new Date();
    let heureEvenement = `${String(maintenant.getHours()).padStart(2, '0')}:${String(maintenant.getMinutes()).padStart(2, '0')}`;
    let dateEvenement = maintenant.toLocaleDateString('fr-FR');

    const inputHeureGlobale = document.getElementById('heure-globale-custom').value;
    if (inputHeureGlobale) {
        heureEvenement = inputHeureGlobale;
    }

    historique.unshift({
        id: maintenant.getTime(),
        date: dateEvenement,
        heure: heureEvenement,
        type,
        detail: detailTexte
    });

    trierHistoriqueChronologique();
    
    const messageToast = (type === 'Repas' && detail === 'Biberon') 
        ? `Biberon ${document.getElementById('quantiteMl').value}ml` 
        : detail;
    afficherToast(messageToast);
    
    sauvegarderDonneesEnLigne();
    remettreHeureActuelle();
}

// ─── Interface Graphique ──────────────────────────────────────────────────────
function mettreAJourInterface() {
    const aujourdhui = new Date().toLocaleDateString('fr-FR');
    let cBib = 0, cSg = 0, cSd = 0, cPipi = 0, cCaca = 0;

    historique.forEach(item => {
        if (item.date === aujourdhui) {
            if (item.detail.includes('Biberon')) cBib++;
            if (item.detail === 'Sein Gauche') cSg++;
            if (item.detail === 'Sein Droit') cSd++;
            if (item.detail === 'Pipi') cPipi++;
            if (item.detail === 'Caca') cCaca++;
        }
    });

    document.getElementById('count-bib').innerText = cBib;
    document.getElementById('count-sg').innerText = cSg;
    document.getElementById('count-sd').innerText = cSd;
    document.getElementById('count-pipi').innerText = cPipi;
    document.getElementById('count-caca').innerText = cCaca;

    remettreHeureActuelle();
}

// ─── Affichage de l'historique regroupé par heure (Heures remises sur chaque élément) ───
function genererVisuelHistorique() {
    const liste = document.getElementById('history-items-list');
    if (!liste) return;
    liste.innerHTML = '';

    if (historique.length === 0) {
        liste.innerHTML = '<div class="app-card" style="text-align:center; color:var(--text-muted);">Aucun événement enregistré</div>';
        return;
    }

    // 1. Groupement par jour
    const groupesParJour = {};
    historique.forEach(item => {
        if (!groupesParJour[item.date]) {
            groupesParJour[item.date] = [];
        }
        groupesParJour[item.date].push(item);
    });

    let htmlResultat = '';
    
    for (const date in groupesParJour) {
        htmlResultat += `
            <div class="historique-jour-titre" style="margin: 20px 0 10px 4px; font-weight: 700; font-size: 0.95rem; color: var(--text-main); display: flex; align-items: center; gap: 8px;">
                📅 ${date} <span style="font-weight: 500; font-size: 0.8rem; color: var(--text-muted);">(${groupesParJour[date].length} action${groupesParJour[date].length > 1 ? 's' : ''})</span>
            </div>
            <div class="historique-jour-bloc" style="display: flex; flex-direction: column; gap: 12px;">
        `;

        // 2. Groupement par heure à l'intérieur du jour
        const groupesParHeure = {};
        groupesParJour[date].forEach(item => {
            if (!groupesParHeure[item.heure]) {
                groupesParHeure[item.heure] = [];
            }
            groupesParHeure[item.heure].push(item);
        });

        // 3. Génération du HTML avec les cadres par heure (Heure sur chaque ligne)
        for (const heure in groupesParHeure) {
            htmlResultat += `
                <div class="app-card" style="padding: 10px 14px; margin-bottom: 0; display: flex; flex-direction: column; gap: 8px; border: 1px solid #edf2f7;">
            `;

            groupesParHeure[heure].forEach((item, index) => {
                let badgeClass = item.type === 'Repas' ? 'bg-repas' : (item.type === 'Traitement' ? 'bg-traitement' : 'bg-soin');
                let indicateurModif = item.modifie ? ' <span style="color: var(--text-muted); font-size: 0.75rem;" title="Modifié">✏️</span>' : '';

                // Ajout d'une petite ligne de séparation interne s'il y a plusieurs éléments à la même heure
                let borderStyle = index > 0 ? 'border-top: 1px solid #f1f5f9; padding-top: 8px;' : '';

                htmlResultat += `
                    <div class="history-item" onclick="ouvrirModal(${item.id})" style="padding: 4px 0; margin-bottom: 0; background: none; border: none; box-shadow: none; border-radius: 0; ${borderStyle}">
                        <div class="history-details">
                            <div class="icon-circle ${badgeClass}" style="width: 34px; height: 34px; font-size: 1.05rem;">${obtenirIcone(item.detail)}</div>
                            <div>
                                <div style="font-weight:600; font-size: 0.9rem; color: var(--text-main);">${item.detail}</div>
                                <div class="history-time" style="font-size: 0.75rem;">À ${item.heure}${indicateurModif}</div>
                            </div>
                        </div>
                        <button class="btn-delete" onclick="event.stopPropagation(); supprimerEvenement(${item.id})" style="font-size: 0.95rem; padding: 4px 6px;">🗑️</button>
                    </div>`;
            });

            htmlResultat += `</div>`; 
        }

        htmlResultat += `</div>`; 
    }

    liste.innerHTML = htmlResultat;
}

// ─── Courbe des Statistiques filtrée par dates ───────────────────────────────
function genererGraphiqueBiberons() {
    const ctx = document.getElementById('graphiqueBiberons');
    if (!ctx) return;

    const valDebut = document.getElementById('stats-date-debut').value;
    const valFin = document.getElementById('stats-date-fin').value;

    const labelsJours = [];
    const volumesMl = [];
    
    let dateCurseur, dateLimiteFin;

    if (!valDebut || !valFin) {
        const maintenant = new Date();
        dateLimiteFin = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
        dateCurseur = new Date(dateLimiteFin);
        dateCurseur.setDate(dateCurseur.getDate() - 6);
    } else {
        const partsDeb = valDebut.split('-');
        const partsFin = valFin.split('-');
        dateCurseur = new Date(parseInt(partsDeb[0]), parseInt(partsDeb[1]) - 1, parseInt(partsDeb[2]));
        dateLimiteFin = new Date(parseInt(partsFin[0]), parseInt(partsFin[1]) - 1, parseInt(partsFin[2]));
    }

    if (dateCurseur > dateLimiteFin) {
        const temp = dateCurseur;
        dateCurseur = dateLimiteFin;
        dateLimiteFin = temp;
    }

    while (dateCurseur <= dateLimiteFin) {
        const strDate = dateCurseur.toLocaleDateString('fr-FR');
        labelsJours.push(strDate.substring(0, 5));

        let totalMlDuJour = 0;
        historique.forEach(item => {
            if (item.date === strDate && item.detail.includes('Biberon')) {
                const match = item.detail.match(/\((\d+)ml\)/);
                if (match && match[1]) {
                    totalMlDuJour += parseInt(match[1]);
                }
            }
        });
        volumesMl.push(totalMlDuJour);
        dateCurseur.setDate(dateCurseur.getDate() + 1);
    }

    if (monGraphique) {
        monGraphique.destroy();
    }

    monGraphique = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labelsJours,
            datasets: [{
                label: 'Total Lait (ml)',
                data: volumesMl,
                borderColor: '#ec626e',
                backgroundColor: 'rgba(236, 98, 110, 0.06)',
                borderWidth: 3,
                tension: 0.4,
                pointBackgroundColor: '#ec626e',
                pointRadius: 4,
                pointHoverRadius: 6,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(0, 0, 0, 0.03)' },
                    ticks: { color: '#8c9aaf', font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#8c9aaf', font: { size: 11, weight: '600' } }
                }
            }
        }
    });
}

function reinitialiserFiltresStats() {
    document.getElementById('stats-date-debut').value = '';
    document.getElementById('stats-date-fin').value = '';
    genererGraphiqueBiberons();
}

function obtenirIcone(detail) {
    if (detail.includes('Biberon')) return '🍼';
    
    if (configurations && configurations.boutons) {
        const boutonAssocie = configurations.boutons.find(b => b.nom === detail);
        if (boutonAssocie) return boutonAssocie.emoji;
    }
    
    if (detail === 'Sein Gauche') return '👈';
    if (detail === 'Sein Droit') return '👉';
    if (detail === 'Inexium') return '✨';
    if (detail === 'Nasonex') return '💧';
    if (detail === 'Vitamine D') return '☀️';
    if (detail === 'Pipi') return '💦';
    if (detail === 'Caca') return '💩';
    if (detail === 'Bain') return '🛁';
    return '📝';
}

function changerEcran(id) {
    document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    
    if (id === 'ecran-historique') {
        genererVisuelHistorique();
    }
    if (id === 'ecran-stats') {
        genererGraphiqueBiberons();
    }
}

function afficherToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    const msgEl = document.getElementById('toast-message');
    if (msgEl) msgEl.innerText = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 1800);
}

function afficherStatutSynchro(s) {
    let el = document.getElementById('sync-indicator');
    if (!el) {
        el = document.createElement('div');
        el.id = 'sync-indicator';
        el.style = 'position:fixed;bottom:10px;right:10px;font-size:10px;color:#aaa;z-index:9999';
        document.body.appendChild(el);
    }
    el.innerText = s;
}

function supprimerEvenement(id) {
    historique = historique.filter(i => i.id !== id);
    sauvegarderDonneesEnLigne();
    if (document.getElementById('ecran-historique').classList.contains('active')) {
        genererVisuelHistorique();
    }
}

function abrirModal(id) { // Alias conservé pour compatibilité si nécessaire
    ouvrirModal(id);
}

function ouvrirModal(id) {
    const i = historique.find(x => x.id === id);
    document.getElementById('edit-id').value = i.id;
    document.getElementById('edit-detail').value = i.detail;
    document.getElementById('edit-heure').value = i.heure;
    const parts = i.date.split('/');
    document.getElementById('edit-date').value = `${parts[2]}-${parts[1]}-${parts[0]}`;
    document.getElementById('modal-modifier').classList.add('actif');
}

function fermerModal() {
    document.getElementById('modal-modifier').classList.remove('actif');
}

function bloquerZoomTactile() {
    document.addEventListener('gesturestart', e => e.preventDefault());
}

function exporterJSON() {
    const d = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(historique, null, 2));
    const a = document.createElement('a');
    a.href = d;
    a.download = "historique.json";
    a.click();
}

function sauvegarderModification() {
    const id = parseInt(document.getElementById('edit-id').value);
    const item = historique.find(i => i.id === id);
    
    if (item) {
        item.detail = document.getElementById('edit-detail').value;
        item.heure = document.getElementById('edit-heure').value;
        item.date = document.getElementById('edit-date').value.split('-').reverse().join('/');
        item.modifie = true;
        trierHistoriqueChronologique();
    }
    
    fermerModal();
    sauvegarderDonneesEnLigne();
    if (document.getElementById('ecran-historique').classList.contains('active')) {
        genererVisuelHistorique();
    }
}

function desactiverZoomDoubleTap() {
    let lastTouchEnd = 0;
    document.addEventListener('touchend', (event) => {
        const now = (new Date()).getTime();
        if (now - lastTouchEnd <= 300) event.preventDefault();
        lastTouchEnd = now;
    }, false);
}
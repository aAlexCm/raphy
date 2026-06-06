let historique = [];
let configurations = { 
    quantiteMlDefaut: 60, 
    nomBebe: "Raphaël",
    boutons: [], 
    themeMode: "light", 
    autoDebut: "23:00", 
    autoFin: "07:00",
    dernierBackup: null // Stockera { date: "JJ/MM/AAAA", heure: "HH:MM", timestamp: 123456789 }
};
let monGraphique = null; 
let intervalleDernierBib = null; 
let appliInitialiseeCorrectement = false; 

const boutonsParDefaut = [
    { id: 1, nom: "Sein Gauche", emoji: "👈", section: "Repas", couleur: "bg-repas" },
    { id: 2, nom: "Sein Droit", emoji: "👉", section: "Repas", couleur: "bg-repas" },
    { id: 3, nom: "Inexium", emoji: "✨", section: "Traitement", couleur: "bg-traitement" },
    { id: 4, nom: "Vitamine D", emoji: "☀️", section: "Traitement", couleur: "bg-traitement" },
    { id: 5, nom: "Pipi", emoji: "💦", section: "Soin", couleur: "bg-soin" },
    { id: 6, nom: "Caca", emoji: "💩", section: "Soin", couleur: "bg-soin" },
    { id: 7, nom: "Bain", emoji: "🛁", section: "Soin", couleur: "bg-soin" }
];

// Sauvegarde ciblée (uniquement la configuration)
async function sauvegarderDonneesEnLigne() {
    if (!appliInitialiseeCorrectement) {
        console.warn("Sauvegarde bloquée : L'initialisation n'est pas validée.");
        return;
    }
    afficherStatutSynchro("Synchro...");
    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, setDoc } = window.firestoreFunctions;
            const docRef = doc(window.db, "journal", "raphael");
            await setDoc(docRef, { configurations }, { merge: true });
            afficherStatutSynchro("À jour ✓");
        }
    } catch (e) {
        console.error("Erreur de sauvegarde Firestore des configurations: ", e);
        afficherStatutSynchro("⚠️ Erreur synchro");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    remettreHeureActuelle();
    afficherSkeletonBoutons();
    setTimeout(() => {
        initialiserAppTempsReel();
    }, 500);
    bloquerZoomTactile();
    desactiverZoomDoubleTap();

    if (intervalleDernierBib) clearInterval(intervalleDernierBib);
    intervalleDernierBib = setInterval(() => {
        calculerTempsDernierBiberon();
        rafraichirThemeSelonRegles();
    }, 60000);
});

function initialiserAppTempsReel() {
    afficherStatutSynchro("Connexion...");
    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, collection, onSnapshot } = window.firestoreFunctions;
            
            const configRef = doc(window.db, "journal", "raphael");
            onSnapshot(configRef, (docSnap) => {
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    configurations = data.configurations || { quantiteMlDefaut: 60, nomBebe: "Raphaël", themeMode: "light", autoDebut: "23:00", autoFin: "07:00", dernierBackup: null };
                    if (!configurations.boutons || configurations.boutons.length === 0) {
                        configurations.boutons = [...boutonsParDefaut];
                    }
                    _appliquerConfig();
                    genererBoutonsDynamiques(); 
                    genererListeGestionBoutons(); 
                    rafraichirThemeSelonRegles();
                    afficherDateDernierBackup();
                } else {
                    configurations.boutons = [...boutonsParDefaut];
                    genererBoutonsDynamiques();
                    genererListeGestionBoutons();
                }
            });

            const eventsColRef = collection(window.db, "journal", "raphael", "evenements");
            onSnapshot(eventsColRef, (snapshot) => {
                historique = [];
                snapshot.forEach((doc) => {
                    const itemData = doc.data();
                    historique.push({
                        id: doc.id, 
                        ...itemData
                    });
                });

                trierHistoriqueChronologique();
                mettreAJourInterface();
                calculerTempsDernierBiberon(); 
                
                appliInitialiseeCorrectement = true;
                desactiverSkeletons();
                afficherStatutSynchro("À jour ✓");
                
                // Vérification du backup quotidien une fois les données chargées
                verifierEtExecuterBackup();

                if (document.getElementById('ecran-stats').classList.contains('active')) {
                    genererGraphiqueBiberons();
                }
                if (document.getElementById('ecran-historique').classList.contains('active')) {
                    genererVisuelHistorique();
                }
            }, (erreur) => {
                console.error("Erreur écoute collection: ", erreur);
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
    
    if (document.getElementById('config-theme-mode')) {
        document.getElementById('config-theme-mode').value = configurations.themeMode || 'light';
        document.getElementById('config-auto-debut').value = configurations.autoDebut || '23:00';
        document.getElementById('config-auto-fin').value = configurations.autoFin || '07:00';
        document.getElementById('zone-plage-horaire').style.display = (configurations.themeMode === 'auto') ? 'flex' : 'none';
    }
}

// Nouvelle fonction pour afficher la date textuelle du dernier backup
function afficherDateDernierBackup() {
    const conteneur = document.getElementById('text-dernier-backup');
    if (!conteneur) return;

    if (configurations.dernierBackup && configurations.dernierBackup.date) {
        conteneur.innerText = `Dernier backup auto : ${configurations.dernierBackup.date} à ${configurations.dernierBackup.heure}`;
    } else {
        conteneur.innerText = "Aucun backup automatique enregistré";
    }
}

// Fonction cruciale : Vérifie la date et lance la copie miroir vers raphael_backup
async function verifierEtExecuterBackup() {
    if (!appliInitialiseeCorrectement || historique.length === 0) return;

    const maintenant = new Date();
    const dateAujourdhui = maintenant.toLocaleDateString('fr-FR'); // Format "JJ/MM/AAAA"
    const heureActuelle = `${String(maintenant.getHours()).padStart(2, '0')}:${String(maintenant.getMinutes()).padStart(2, '0')}`;

    // Si un backup a déjà été fait aujourd'hui, on stoppe
    if (configurations.dernierBackup && configurations.dernierBackup.date === dateAujourdhui) {
        console.log(`[Backup] Déjà exécuté aujourd'hui (${dateAujourdhui}).`);
        return;
    }

    console.log(`[Backup] Nouveau jour détecté. Lancement de la sauvegarde automatique...`);
    afficherStatutSynchro("Backup auto...");

    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, setDoc } = window.firestoreFunctions;

            // 1. On prépare la copie exacte à envoyer dans le document "raphael_backup"
            const backupRef = doc(window.db, "journal", "raphael_backup");
            
            // On sauvegarde la configuration ET la liste complète des événements à cet instant T
            await setDoc(backupRef, {
                dateBackup: dateAujourdhui,
                heureBackup: heureActuelle,
                timestampBackup: maintenant.getTime(),
                configurationsSauvegardees: configurations,
                historiqueSauvegarde: historique
            });

            // 2. On met à jour la date du dernier backup réussi dans nos réglages vivants
            configurations.dernierBackup = {
                date: dateAujourdhui,
                heure: heureActuelle,
                timestamp: maintenant.getTime()
            };

            // 3. On enregistre le réglage mis à jour en ligne
            const configRef = doc(window.db, "journal", "raphael");
            await setDoc(configRef, { configurations }, { merge: true });

            afficherDateDernierBackup();
            console.log("[Backup] Sauvegarde miroir effectuée avec succès dans raphael_backup.");
            afficherStatutSynchro("À jour ✓");
        }
    } catch (error) {
        console.error("Erreur lors du backup automatique quotidien :", error);
        afficherStatutSynchro("⚠️ Échec backup auto");
    }
}

function appliquerThemeSombreVisuel(modeSombreActif) {
    if (modeSombreActif) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
    if (document.getElementById('ecran-stats').classList.contains('active')) {
        genererGraphiqueBiberons();
    }
}

function estDansLaPlageHoraire(heureCourante, heureDebut, heureFin) {
    const [hCourante, mCourante] = heureCourante.split(':').map(Number);
    const [hDebut, mDebut] = heureDebut.split(':').map(Number);
    const [hFin, mFin] = heureFin.split(':').map(Number);

    const minutesCourantes = hCourante * 60 + mCourante;
    const minutesDebut = hDebut * 60 + mDebut;
    const minutesFin = hFin * 60 + mFin;

    if (minutesDebut <= minutesFin) {
        return minutesCourantes >= minutesDebut && minutesCourantes < minutesFin;
    } else {
        return minutesCourantes >= minutesDebut || minutesCourantes < minutesFin;
    }
}

function rafraichirThemeSelonRegles() {
    if (configurations.themeMode === 'dark') {
        appliquerThemeSombreVisuel(true);
    } else if (configurations.themeMode === 'light') {
        appliquerThemeSombreVisuel(false);
    } else if (configurations.themeMode === 'auto') {
        const maintenant = new Date();
        const heureStr = String(maintenant.getHours()).padStart(2, '0');
        const minuteStr = String(maintenant.getMinutes()).padStart(2, '0');
        const heureActuelleStr = `${heureStr}:${minuteStr}`;

        const debut = configurations.autoDebut || "23:00";
        const fin = configurations.autoFin || "07:00";

        const doitEtreSombre = estDansLaPlageHoraire(heureActuelleStr, debut, fin);
        appliquerThemeSombreVisuel(doitEtreSombre);
    }
}

function changerModeTheme(nouveauMode) {
    configurations.themeMode = nouveauMode;
    document.getElementById('zone-plage-horaire').style.display = (nouveauMode === 'auto') ? 'flex' : 'none';
    rafraichirThemeSelonRegles();
    sauvegarderDonneesEnLigne();
}

function sauvegarderPlageHoraire() {
    configurations.autoDebut = document.getElementById('config-auto-debut').value || "23:00";
    configurations.autoFin = document.getElementById('config-auto-fin').value || "07:00";
    rafraichirThemeSelonRegles();
    sauvegarderDonneesEnLigne();
}

function calculerTempsDernierBiberon() {
    const conteneurText = document.getElementById('text-dernier-biberon');
    if (!conteneurText) return;

    const dernierBib = historique.find(item => item.detail && item.detail.includes('Biberon'));

    if (!dernierBib) {
        conteneurText.innerText = "Aucun biberon enregistré";
        return;
    }

    try {
        const partsDate = dernierBib.date.split('/');
        const isoString = `${partsDate[2]}-${partsDate[1]}-${partsDate[0]}T${dernierBib.heure}:00`;
        const dateEvenement = new Date(isoString);
        const maintenant = new Date();

        const differenceMs = maintenant - dateEvenement;

        if (differenceMs < 0) {
            conteneurText.innerText = "Dernier biberon enregistré dans le futur";
            return;
        }

        const totalMinutes = Math.floor(differenceMs / 60000);
        const heures = Math.floor(totalMinutes / 60); 
        const minutes = totalMinutes % 60;

        if (heures === 0) {
            conteneurText.innerText = `Dernier biberon il y a ${minutes} min`;
        } else {
            conteneurText.innerText = `Dernier biberon il y a ${heures}h${String(minutes).padStart(2, '0')}`;
        }
    } catch (error) {
        console.error("Erreur de calcul du temps écoulé :", error);
        conteneurText.innerText = "Erreur d'affichage";
    }
}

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
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: var(--bg-card-managed); border-radius: 14px; border: 1px solid var(--border-light);">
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

function trierHistoriqueChronologique() {
    historique.sort((a, b) => {
        if (!a.date || !b.date || !a.heure || !b.heure) return 0;
        const partsA = a.date.split('/');
        const partsB = b.date.split('/');
        const dateTimeA = new Date(`${partsA[2]}-${partsA[1]}-${partsA[0]}T${a.heure}:00`);
        const dateTimeB = new Date(`${partsB[2]}-${partsB[1]}-${partsB[0]}T${b.heure}:00`);
        
        if (dateTimeB - dateTimeA !== 0) {
            return dateTimeB - dateTimeA; 
        }
        return (b.timestamp || 0) - (a.timestamp || 0); 
    });
}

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

async function enregistrerAction(type, detail) {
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

    const nouvelEvenement = {
        timestamp: maintenant.getTime(),
        date: dateEvenement,
        heure: heureEvenement,
        type,
        detail: detailTexte,
        modifie: false
    };

    const messageToast = (type === 'Repas' && detail === 'Biberon') 
        ? `Biberon ${document.getElementById('quantiteMl').value}ml` 
        : detail;
    afficherToast(messageToast);

    try {
        if (window.db && window.firestoreFunctions) {
            const { collection, addDoc } = window.firestoreFunctions;
            const colRef = collection(window.db, "journal", "raphael", "evenements");
            await addDoc(colRef, nouvelEvenement);
        }
    } catch (e) {
        console.error("Erreur d'ajout addDoc Firestore :", e);
        afficherStatutSynchro("⚠️ Erreur ajout");
    }
}

function mettreAJourInterface() {
    const aujourdhui = new Date().toLocaleDateString('fr-FR');
    let cBib = 0, cSg = 0, cSd = 0, cPipi = 0, cCaca = 0;

    historique.forEach(item => {
        if (item.date === aujourdhui && item.detail) {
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
}

function genererVisuelHistorique() {
    const liste = document.getElementById('history-items-list');
    if (!liste) return;
    liste.innerHTML = '';

    if (historique.length === 0) {
        liste.innerHTML = '<div class="app-card" style="text-align:center; color:var(--text-muted);">Aucun événement enregistré</div>';
        return;
    }

    trierHistoriqueChronologique();

    const listeJoursOrdonnee = [];
    const groupesParJour = {};

    historique.forEach(item => {
        if (!item.date) item.date = new Date().toLocaleDateString('fr-FR');
        if (!groupesParJour[item.date]) {
            groupesParJour[item.date] = [];
            listeJoursOrdonnee.push(item.date);
        }
        groupesParJour[item.date].push(item);
    });

    let htmlResultat = '';
    
    listeJoursOrdonnee.forEach(date => {
        htmlResultat += `
            <div class="historique-jour-titre" style="margin: 20px 0 10px 4px; font-weight: 700; font-size: 0.95rem; color: var(--text-main); display: flex; align-items: center; gap: 8px;">
                📅 ${date} <span style="font-weight: 500; font-size: 0.8rem; color: var(--text-muted);">(${groupesParJour[date].length} action${groupesParJour[date].length > 1 ? 's' : ''})</span>
            </div>
            <div class="historique-jour-bloc" style="display: flex; flex-direction: column; gap: 12px;">
        `;

        const listeHeuresOrdonnee = [];
        const groupesParHeure = {};

        groupesParJour[date].forEach(item => {
            const heureBranche = item.heure ? item.heure.split(':')[0] : "00"; 
            if (!groupesParHeure[heureBranche]) {
                groupesParHeure[heureBranche] = [];
                listeHeuresOrdonnee.push(heureBranche);
            }
            groupesParHeure[heureBranche].push(item);
        });

        listeHeuresOrdonnee.forEach(heure => {
            const actionsDeLHeure = groupesParHeure[heure];
            htmlResultat += `
                <div class="app-card" style="padding: 10px 14px; margin-bottom: 0; display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--border-light);">
                    <div style="font-size: 0.75rem; font-weight: 700; color: var(--text-muted); margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px dashed var(--border-light);">
                        🕒 Vers ${heure}h00
                    </div>
            `;

            actionsDeLHeure.forEach((item) => {
                let badgeClass = item.type === 'Repas' ? 'bg-repas' : (item.type === 'Traitement' ? 'bg-traitement' : 'bg-soin');
                let indicateurModif = item.modifie ? ' <span style="color: var(--text-muted); font-size: 0.75rem;" title="Modifié">✏️</span>' : '';
                let detailTexte = item.detail || "Événement";
                let heureTexte = item.heure || "--:--";

                let idSecurise = (item.id && item.id !== "undefined") ? item.id : "";

                htmlResultat += `
                    <div class="history-item" onclick="${idSecurise ? `ouvrirModal('${idSecurise}')` : ''}" style="padding: 6px 0; margin-bottom: 0; background: none; border: none; box-shadow: none; border-radius: 0; display: flex; justify-content: space-between; align-items: center;">
                        <div class="history-details" style="display: flex; align-items: center; gap: 10px;">
                            <div class="icon-circle ${badgeClass}" style="width: 32px; height: 32px; font-size: 1rem; margin: 0;">${obtenirIcone(detailTexte)}</div>
                            <div>
                                <div style="font-weight:600; font-size: 0.9rem; color: var(--text-main); text-align: left;">${detailTexte}</div>
                                <div class="history-time" style="font-size: 0.75rem; color: var(--text-muted); text-align: left;">${heureTexte}${indicateurModif}</div>
                            </div>
                        </div>
                        <button class="btn-delete" onclick="event.stopPropagation(); supprimerEvenement('${idSecurise}', '${detailTexte}', '${item.date}', '${heureTexte}')" style="font-size: 0.95rem; padding: 4px 6px; background: none; border: none; cursor: pointer;">🗑️</button>
                    </div>
                `;
            });
            htmlResultat += `</div>`; 
        });
        htmlResultat += `</div>`; 
    });

    liste.innerHTML = htmlResultat;
}

function genererGraphiqueBiberons() {
    const ctx = document.getElementById('graphiqueBiberons');
    if (!ctx) return;

    const valDebut = document.getElementById('stats-date-debut').value;
    const valFin = document.getElementById('stats-date-fin').value;

    const labelsJours = [];
    const volumesMl = [];
    const aujourdhuiStr = new Date().toLocaleDateString('fr-FR');
    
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

    const volumesPourMoyenne = [];

    while (dateCurseur <= dateLimiteFin) {
        const strDate = dateCurseur.toLocaleDateString('fr-FR');
        labelsJours.push(strDate.substring(0, 5));

        let totalMlDuJour = 0;
        historique.forEach(item => {
            if (item.date === strDate && item.detail && item.detail.includes('Biberon')) {
                const match = item.detail.match(/\((\d+)ml\)/);
                if (match && match[1]) {
                    totalMlDuJour += parseInt(match[1]);
                }
            }
        });
        
        volumesMl.push(totalMlDuJour);

        if (strDate !== aujourdhuiStr) {
            volumesPourMoyenne.push(totalMlDuJour);
        }
        dateCurseur.setDate(dateCurseur.getDate() + 1);
    }

    const sommeMl = volumesPourMoyenne.reduce((a, b) => a + b, 0);
    const moyenneMl = volumesPourMoyenne.length > 0 ? Math.round(sommeMl / volumesPourMoyenne.length) : 0;
    const listeLigneMoyenne = Array(volumesMl.length).fill(moyenneMl);

    document.getElementById('stats-moyenne-val').innerText = `${moyenneMl} ml / jour`;

    const elementEvolution = document.getElementById('stats-evolution-val');
    let mlSemaineActuelle = 0;
    let mlSemainePrecedente = 0;

    const aujour = new Date();
    aujour.setHours(0,0,0,0);

    for (let i = 1; i <= 7; i++) {
        const dActuelle = new Date(aujour); dActuelle.setDate(dActuelle.getDate() - i);
        const dPrecedente = new Date(aujour); dPrecedente.setDate(dPrecedente.setDate() - (i + 7));

        const strActuelle = dActuelle.toLocaleDateString('fr-FR');
        const strPrecedente = dPrecedente.toLocaleDateString('fr-FR');

        historique.forEach(item => {
            if (item.detail && item.detail.includes('Biberon')) {
                const match = item.detail.match(/\((\d+)ml\)/);
                if (match && match[1]) {
                    if (item.date === strActuelle) mlSemaineActuelle += parseInt(match[1]);
                    if (item.date === strPrecedente) mlSemainePrecedente += parseInt(match[1]);
                }
            }
        });
    }

    const moyActuelle = Math.round(mlSemaineActuelle / 7);
    const moyPrecedente = Math.round(mlSemainePrecedente / 7);

    if (moyPrecedente > 0) {
        const pourcentageEvolution = Math.round(((moyActuelle - moyPrecedente) / moyPrecedente) * 100);
        if (pourcentageEvolution > 0) {
            elementEvolution.innerText = `+${pourcentageEvolution}%`;
            elementEvolution.style.color = "#48bb78"; 
        } else if (pourcentageEvolution < 0) {
            elementEvolution.innerText = `${pourcentageEvolution}%`;
            elementEvolution.style.color = "#e53e3e"; 
        } else {
            elementEvolution.innerText = "0% (Stable)";
            elementEvolution.style.color = "var(--text-muted)";
        }
    } else {
        elementEvolution.innerText = "--";
        elementEvolution.style.color = "var(--text-muted)";
    }

    const isDark = document.body.classList.contains('dark-mode');
    const tickColorValue = isDark ? '#a0aec0' : '#8c9aaf';
    const gridColorValue = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)';
    const avgLineColor = isDark ? '#cbd5e0' : '#718096';

    if (monGraphique) {
        monGraphique.destroy();
    }

    monGraphique = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labelsJours,
            datasets: [
                {
                    label: 'Total Lait (ml)',
                    data: volumesMl,
                    borderColor: '#ec626e',
                    backgroundColor: isDark ? 'rgba(236, 98, 110, 0.15)' : 'rgba(236, 98, 110, 0.06)',
                    borderWidth: 3,
                    tension: 0.4,
                    pointBackgroundColor: '#ec626e',
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: true,
                    order: 1
                },
                {
                    label: 'Moyenne',
                    data: listeLigneMoyenne,
                    borderColor: avgLineColor,
                    borderWidth: 1.5,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    order: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            resizeDelay: 50,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: gridColorValue },
                    ticks: { color: tickColorValue, font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: tickColorValue, font: { size: 11, weight: '600' } }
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

function changerEcran(id) {
    document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    if (id === 'ecran-historique') {
        genererVisuelHistorique();
    }
    if (id === 'ecran-stats') {
        setTimeout(() => {
            genererGraphiqueBiberons();
        }, 50);
    }
}

function obtenirIcone(detail) {
    if (!detail) return '📝';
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

function afficherSkeletonBoutons() {
    const skeletonBtn = (couleur) => `
        <div class="btn-action-app btn-skeleton">
            <div class="icon-circle skeleton-circle ${couleur}"></div>
            <div class="skeleton-text"></div>
        </div>`;

    const zoneRepas = document.getElementById('zone-boutons-repas');
    const zoneTraitement = document.getElementById('zone-boutons-traitement');
    const zoneSoin = document.getElementById('zone-boutons-soin');

    if (zoneRepas)     zoneRepas.innerHTML     = skeletonBtn('bg-repas').repeat(2);
    if (zoneTraitement) zoneTraitement.innerHTML = skeletonBtn('bg-traitement').repeat(2);
    if (zoneSoin)      zoneSoin.innerHTML      = skeletonBtn('bg-soin').repeat(4);

    const biberonUi = document.querySelector('.biberon-ui');
    if (biberonUi) biberonUi.classList.add('is-loading');
}

function desactiverSkeletons() {
    const recapBar = document.getElementById('recap-bar-wrapper');
    if (recapBar) recapBar.classList.remove('is-loading');

    const dernierBib = document.getElementById('dernier-biberon-container');
    if (dernierBib) dernierBib.classList.remove('is-loading');

    const biberonUi = document.querySelector('.biberon-ui');
    if (biberonUi) biberonUi.classList.remove('is-loading');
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

async function supprimerEvenement(id, detail, date, heure) {
    afficherStatutSynchro("Suppression...");

    if (!id || id === "undefined" || id.trim() === "") {
        console.warn("ID non défini. Suppression locale par correspondance des valeurs.");
        
        try {
            if (window.db && window.firestoreFunctions) {
                const { collection, getDocs, deleteDoc, doc } = window.firestoreFunctions;
                const colRef = collection(window.db, "journal", "raphael", "evenements");
                const snapshot = await getDocs(colRef);
                
                let supprimeUnElement = false;
                
                for (const docSnap of snapshot.docs) {
                    const data = docSnap.data();
                    if (data.detail === detail && data.date === date && data.heure === heure) {
                        const refUnique = doc(window.db, "journal", "raphael", "evenements", docSnap.id);
                        await deleteDoc(refUnique);
                        supprimeUnElement = true;
                        break; 
                    }
                }
                
                if (supprimeUnElement) {
                    afficherToast("Doublon supprimé");
                } else {
                    historique = historique.filter(x => !(x.detail === detail && x.date === date && x.heure === heure));
                    genererVisuelHistorique();
                    afficherToast("Nettoyé");
                }
            }
        } catch (err) {
            console.error("Erreur lors de la purge du doublon anonyme :", err);
            afficherStatutSynchro("⚠️ Erreur suppression");
        }
        return;
    }

    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, deleteDoc } = window.firestoreFunctions;
            const docRef = doc(window.db, "journal", "raphael", "evenements", id);
            await deleteDoc(docRef);
            afficherToast("Événement supprimé");
        }
    } catch (e) {
        console.error("Erreur lors de l'exécution de deleteDoc classique : ", e);
        afficherStatutSynchro("⚠️ Erreur suppression");
    }
}

function ouvrirModal(id) {
    if (!id || id === "undefined") return;
    const i = historique.find(x => x.id === id);
    if(!i) return;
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

async function sauvegarderModification() {
    const id = document.getElementById('edit-id').value;
    const nouveauDetail = document.getElementById('edit-detail').value;
    const nouvelleHeure = document.getElementById('edit-heure').value;
    const nouvelleDate = document.getElementById('edit-date').value.split('-').reverse().join('/');
    
    fermerModal();
    afficherStatutSynchro("Modification...");

    try {
        if (window.db && window.firestoreFunctions) {
            const { doc, updateDoc } = window.firestoreFunctions;
            const docRef = doc(window.db, "journal", "raphael", "evenements", id);
            
            await updateDoc(docRef, {
                detail: nouveauDetail,
                heure: nouvelleHeure,
                date: nouvelleDate,
                modifie: true
            });
            afficherToast("Événement mis à jour");
        }
    } catch (e) {
        console.error("Erreur updateDoc : ", e);
        afficherStatutSynchro("⚠️ Erreur modif");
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
    configurations.boutons = configurations.boutons.filter(b => b.id !== id);
    await sauvegarderDonneesEnLigne();
    afficherToast("Bouton supprimé");
}
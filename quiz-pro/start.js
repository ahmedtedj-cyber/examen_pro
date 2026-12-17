'use strict';
/* Charge les données (PostgreSQL ou fichier) puis démarre le serveur. */
require('./lib/store').init()
  .then(() => require('./server'))
  .catch((e) => { console.error('Démarrage impossible :', e.message); process.exit(1); });

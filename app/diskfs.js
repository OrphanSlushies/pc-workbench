// PC Workbench — plain file access. Electron's own fs treats every .asar file as a folder: it reports the wrong size for it and
// keeps it open, so Discord and other Electron apps couldn't update or be cleaned up while this app was running.
// Use this for anything on the PC. Files inside this app's own package still need require('fs').
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); /* the tests run without Electron */ }
module.exports = fs;

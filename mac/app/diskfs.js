// Mac Workbench — plain file access. Electron's own fs treats every .asar file as a folder: it reports the wrong size for it and
// keeps it open, and folders that hold one (Discord, this app itself) could not be deleted, which broke the update after the first one.
// Use this for anything on the Mac. Files inside this app's own package still need require('fs').
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); /* the tests run without Electron */ }
module.exports = fs;

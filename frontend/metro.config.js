const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// https://metrobundler.dev/docs/configuration/#watchfolders
config.watchFolders.push(path.resolve(__dirname, '../backend/supabase/functions/_shared'));
module.exports = config;

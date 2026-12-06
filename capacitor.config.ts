import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.commandesure.app',
  appName: 'Commande Sûre',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  android: {
    allowMixedContent: false,
  },
};

export default config;

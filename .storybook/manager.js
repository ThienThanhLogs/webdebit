import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

addons.setConfig({
  theme: create({ base: 'light', brandTitle: 'HTH UI Library', brandUrl: './', brandTarget: '_self', colorPrimary: '#16324f', colorSecondary: '#1c5cab',
    fontBase: '"Segoe UI", system-ui, sans-serif' }),
});

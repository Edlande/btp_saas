const rawApiUrl = import.meta.env.VITE_API_URL?.trim() || '';
const rawAppUrl = import.meta.env.VITE_APP_URL?.trim() || 'http://app.localhost:8000';

export const APP_CONFIG = {
  apiUrl: rawApiUrl.replace(/\/+$/, ''),
  appUrl: rawAppUrl.replace(/\/+$/, ''),
} as const;

export const APP_ROUTES = {
  login: `${APP_CONFIG.appUrl}/#login`,
  register: `${APP_CONFIG.appUrl}/#register`,
  registerOwner: `${APP_CONFIG.appUrl}/#register?role=owner`,
  registerPro: `${APP_CONFIG.appUrl}/#register?role=pro`,
} as const;

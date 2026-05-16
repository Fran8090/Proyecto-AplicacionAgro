export const FIELD_STORAGE_KEY = "micampo.fields";
export const WEATHER_KEY_STORAGE_KEY = "micampo.openweather.key";
export const CROP_PROFILE_STORAGE_KEY = "micampo.crop-profiles";
export const GEMINI_KEY_STORAGE_KEY = "micampo.gemini.key";

export function loadFields() {
  const raw = window.localStorage.getItem(FIELD_STORAGE_KEY);

  if (!raw) {
    return [];
  }

  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveFields(fields) {
  window.localStorage.setItem(FIELD_STORAGE_KEY, JSON.stringify(fields));
}

export function loadCropProfiles(defaultProfiles) {
  const raw = window.localStorage.getItem(CROP_PROFILE_STORAGE_KEY);

  if (!raw) {
    return defaultProfiles;
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      ...defaultProfiles,
      ...parsed,
    };
  } catch {
    return defaultProfiles;
  }
}

export function saveCropProfiles(profiles) {
  window.localStorage.setItem(CROP_PROFILE_STORAGE_KEY, JSON.stringify(profiles));
}

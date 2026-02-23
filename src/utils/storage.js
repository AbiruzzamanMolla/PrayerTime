export const storage = {
    get: (key) => {
        return new Promise((resolve) => {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                chrome.storage.local.get([key], (result) => {
                    if (result[key] !== undefined) {
                        resolve(result[key]);
                    } else {
                        // Fallback to localStorage for existing users migrating
                        try {
                            const value = localStorage.getItem(key);
                            const parsed = value ? JSON.parse(value) : null;
                            if (parsed !== null) {
                                chrome.storage.local.set({ [key]: parsed });
                            }
                            resolve(parsed);
                        } catch (e) {
                            resolve(null);
                        }
                    }
                });
            } else {
                try {
                    const value = localStorage.getItem(key);
                    resolve(value ? JSON.parse(value) : null);
                } catch (e) {
                    console.warn("Error reading from localStorage:", e);
                    resolve(null);
                }
            }
        });
    },

    set: (key, value) => {
        return new Promise((resolve) => {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                chrome.storage.local.set({ [key]: value }, () => resolve());
            } else {
                try {
                    localStorage.setItem(key, JSON.stringify(value));
                } catch (e) {
                    console.warn("Error writing to localStorage:", e);
                }
                resolve();
            }
        });
    },

    remove: (key) => {
        return new Promise((resolve) => {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                chrome.storage.local.remove([key], () => resolve());
            } else {
                try {
                    localStorage.removeItem(key);
                } catch (e) {
                    console.warn("Error removing from localStorage:", e);
                }
                resolve();
            }
        });
    },
};

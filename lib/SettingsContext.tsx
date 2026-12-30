"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

interface Settings {
  websiteName: string;
  logoUrl: string;
  faviconUrl: string;
  contactEmail: string;
  contactPhone: string;
  whatsappNumber: string;
  address: string;
  mapIframe: string;
  socialLinks: {
    facebook: string;
    instagram: string;
    twitter: string;
    youtube: string;
  };
  tariffNote?: string;
}

interface SettingsContextType {
  settings: Settings;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const defaultSettings: Settings = {
  websiteName: "SV Tour & Travels",
  logoUrl: "",
  faviconUrl: "",
  contactEmail: "info@svtourtravels.com",
  contactPhone: "+91 90877 37114",
  whatsappNumber: "+91 90877 37114",
  address: "123 Travel Street, Destination City, Tamil Nadu, India 600001",
  mapIframe: "",
  socialLinks: {
    facebook: "",
    instagram: "",
    twitter: "",
    youtube: "",
  },
  tariffNote: "",
};

const SettingsContext = createContext<SettingsContextType>({
  settings: defaultSettings,
  loading: true,
  refreshSettings: async () => {},
});

export const useSettings = () => useContext(SettingsContext);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [loading, setLoading] = useState(true);

  const fetchSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      
      const text = await res.text();
      if (!text || text.trim() === "") {
        console.error("Empty response from settings API");
        return;
      }
      
      let data;
      try {
        data = JSON.parse(text);
      } catch (parseError) {
        console.error("Failed to parse settings JSON:", text);
        return;
      }
      
      if (res.ok && data.success) {
        const settingsData = data.data || data;
        // Merge with defaultSettings to ensure all properties exist
        setSettings({
          ...defaultSettings,
          ...settingsData,
          socialLinks: {
            ...defaultSettings.socialLinks,
            ...(settingsData.socialLinks || {})
          }
        });

        // Update favicon dynamically
        if (settingsData.faviconUrl) {
          // Helper to update or create link tags
          const updateOrCreateLink = (rel: string, href: string) => {
            const existingLinks = document.querySelectorAll(`link[rel~='${rel}']`);
            if (existingLinks.length > 0) {
              existingLinks.forEach(link => {
                (link as HTMLLinkElement).href = href;
              });
            } else {
              const link = document.createElement('link');
              link.rel = rel;
              link.href = href;
              document.head.appendChild(link);
            }
          };

          updateOrCreateLink('icon', settingsData.faviconUrl);
          updateOrCreateLink('apple-touch-icon', settingsData.faviconUrl);
        }

        // Update title dynamically
        if (settingsData.websiteName) {
          document.title = `${settingsData.websiteName} | Modern Tour Booking Website`;
        }
      }
    } catch (error) {
      console.error("Failed to fetch settings:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, loading, refreshSettings: fetchSettings }}>
      {children}
    </SettingsContext.Provider>
  );
};

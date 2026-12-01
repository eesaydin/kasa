"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";

interface AppHeaderContextType {
  headerButtons: ReactNode[];
  setHeaderButtons: (buttons: ReactNode[]) => void;
}

const AppHeaderContext = createContext<AppHeaderContextType | undefined>(undefined);

export const AppHeaderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [headerButtons, setHeaderButtons] = useState<ReactNode[]>([]);

  return (
    <AppHeaderContext.Provider value={{ headerButtons, setHeaderButtons }}>
      {children}
    </AppHeaderContext.Provider>
  );
};

export const useAppHeader = () => {
  const context = useContext(AppHeaderContext);
  if (!context) {
    throw new Error("useAppHeader must be used within AppHeaderProvider");
  }
  return context;
};

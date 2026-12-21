import type React from 'react';
import type { ToolsPageProps } from '../components/ToolsPage';

type ToolsPageComponent = React.ComponentType<ToolsPageProps>;

let cachedToolsPage: ToolsPageComponent | null = null;
let inflightLoad: Promise<ToolsPageComponent> | null = null;

export function getLoadedToolsPage(): ToolsPageComponent | null {
  return cachedToolsPage;
}

export function setLoadedToolsPage(component: ToolsPageComponent): void {
  cachedToolsPage = component;
}

export async function loadToolsPage(): Promise<ToolsPageComponent> {
  if (cachedToolsPage) return cachedToolsPage;
  if (!inflightLoad) {
    inflightLoad = import('../components/ToolsPage').then(m => {
      cachedToolsPage = m.ToolsPage;
      return m.ToolsPage;
    });
  }
  return inflightLoad;
}

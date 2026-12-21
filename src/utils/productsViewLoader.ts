import type React from 'react';
import type { ProductsViewProps } from '../components/ProductsView';

type ProductsViewComponent = React.ComponentType<ProductsViewProps>;

let cachedProductsView: ProductsViewComponent | null = null;
let inflightLoad: Promise<ProductsViewComponent> | null = null;

export function getLoadedProductsView(): ProductsViewComponent | null {
  return cachedProductsView;
}

export function setLoadedProductsView(component: ProductsViewComponent): void {
  cachedProductsView = component;
}

export async function loadProductsView(): Promise<ProductsViewComponent> {
  if (cachedProductsView) return cachedProductsView;
  if (!inflightLoad) {
    inflightLoad = import('../components/ProductsView').then(m => {
      cachedProductsView = m.ProductsView;
      return m.ProductsView;
    });
  }
  return inflightLoad;
}

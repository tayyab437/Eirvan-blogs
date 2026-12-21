import type React from 'react';
import type { ProductDetailViewProps } from '../components/ProductDetailView';

type ProductDetailViewComponent = React.ComponentType<ProductDetailViewProps>;

let cachedProductDetailView: ProductDetailViewComponent | null = null;
let inflightLoad: Promise<ProductDetailViewComponent> | null = null;

export function getLoadedProductDetailView(): ProductDetailViewComponent | null {
  return cachedProductDetailView;
}

export function setLoadedProductDetailView(component: ProductDetailViewComponent): void {
  cachedProductDetailView = component;
}

export async function loadProductDetailView(): Promise<ProductDetailViewComponent> {
  if (cachedProductDetailView) return cachedProductDetailView;
  if (!inflightLoad) {
    inflightLoad = import('../components/ProductDetailView').then(m => {
      cachedProductDetailView = m.ProductDetailView;
      return m.ProductDetailView;
    });
  }
  return inflightLoad;
}

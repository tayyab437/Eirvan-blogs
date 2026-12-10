import type React from 'react';
import type { ArticleViewProps } from '../components/ArticleView';

type ArticleViewComponent = React.ComponentType<ArticleViewProps>;

let cachedArticleView: ArticleViewComponent | null = null;
let inflightLoad: Promise<ArticleViewComponent> | null = null;

export function getLoadedArticleView(): ArticleViewComponent | null {
  return cachedArticleView;
}

export function setLoadedArticleView(component: ArticleViewComponent): void {
  cachedArticleView = component;
}

export async function loadArticleView(): Promise<ArticleViewComponent> {
  if (cachedArticleView) return cachedArticleView;
  if (!inflightLoad) {
    inflightLoad = import('../components/ArticleView').then(m => {
      cachedArticleView = m.ArticleView;
      return m.ArticleView;
    });
  }
  return inflightLoad;
}

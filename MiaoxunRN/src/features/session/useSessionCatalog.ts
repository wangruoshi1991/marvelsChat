import { useState } from 'react';
import {
  ProductCatalogProductDTO,
  ProductEntitlementDTO,
} from '../../models/api';

export function useSessionCatalog() {
  // Keep the published product snapshot alongside Agent access. Product
  // entry points and consent screens must consume the server release result
  // instead of reconstructing it from the user_agents projection.
  const [products, setProducts] = useState<ProductCatalogProductDTO[]>([]);
  const [entitlements, setEntitlements] = useState<ProductEntitlementDTO[]>([]);
  const [catalogRevision, setCatalogRevision] = useState<string | null>(null);

  return {
    products,
    setProducts,
    entitlements,
    setEntitlements,
    catalogRevision,
    setCatalogRevision,
  };
}

export type SessionCatalog = ReturnType<typeof useSessionCatalog>;

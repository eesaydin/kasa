"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { ProductsProvider } from "@/contexts/products-context";
import { CustomersProvider } from "@/contexts/customers-context";
import { SuppliersProvider } from "@/contexts/suppliers-context";
import { ProductSearchRankingProvider } from "@/contexts/product-search-ranking-context";

function needsProductsProvider(pathname: string) {
  return (
    pathname === "/pos" ||
    pathname === "/stock" ||
    pathname === "/barcode-print" ||
    pathname === "/reports" ||
    pathname === "/settings/online-listings" ||
    pathname.startsWith("/products") ||
    pathname.startsWith("/suppliers/") ||
    pathname.startsWith("/refund/") ||
    pathname === "/admin/product-merge" ||
    pathname === "/admin/missing-images"
  );
}

function needsCustomersProvider(pathname: string) {
  return (
    pathname === "/pos" ||
    pathname.startsWith("/customers") ||
    pathname.startsWith("/refund/")
  );
}

function needsSuppliersProvider(pathname: string) {
  return (
    pathname === "/stock" ||
    pathname === "/products" ||
    pathname === "/suppliers" ||
    pathname.startsWith("/suppliers/") ||
    pathname.startsWith("/products/")
  );
}

function needsProductSearchRankingProvider(pathname: string) {
  return (
    pathname === "/pos" ||
    pathname === "/stock" ||
    pathname === "/barcode-print" ||
    pathname === "/reports" ||
    pathname.startsWith("/products") ||
    pathname.startsWith("/suppliers/") ||
    pathname.startsWith("/refund/") ||
    pathname === "/admin/product-merge" ||
    pathname === "/admin/missing-images"
  );
}

export function AppDataProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";

  let tree = children;

  if (needsProductSearchRankingProvider(pathname)) {
    tree = <ProductSearchRankingProvider>{tree}</ProductSearchRankingProvider>;
  }

  if (needsSuppliersProvider(pathname)) {
    tree = <SuppliersProvider>{tree}</SuppliersProvider>;
  }

  if (needsCustomersProvider(pathname)) {
    tree = <CustomersProvider>{tree}</CustomersProvider>;
  }

  if (needsProductsProvider(pathname)) {
    tree = <ProductsProvider>{tree}</ProductsProvider>;
  }

  return <>{tree}</>;
}

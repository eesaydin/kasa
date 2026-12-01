import { Product } from '@/types';

/**
 * Represents a product group with parent-child relationship
 */
export interface ProductGroup {
  product: Product;        // Parent, standalone, or orphaned child product
  children: Product[];     // Child products (empty for standalone/orphaned)
  isParent: boolean;       // True if this product has children
  isOrphan: boolean;       // True if this is a child with archived/missing parent
}

/**
 * Groups products by parent-child relationship for nested display
 *
 * Rules:
 * - Parent products (parentProductId === null, has children) → shown with children
 * - Standalone products (parentProductId === null, no children) → shown normally
 * - Orphaned children (parentProductId exists but parent is archived/missing) → shown as standalone
 * - Normal children → grouped under their parent
 *
 * @param products - Array of products to group
 * @returns Array of ProductGroup objects for rendering
 */
export function groupProductsByParent(products: Product[]): ProductGroup[] {
  // Separate products into categories
  const parentCandidates = products.filter(p => !p.parentProductId);
  const children = products.filter(p => p.parentProductId);

  // Build product groups
  const groups: ProductGroup[] = [];

  // Process parent candidates and standalone products
  parentCandidates.forEach(product => {
    const productChildren = children.filter(c => c.parentProductId === product.id);

    groups.push({
      product,
      children: productChildren,
      isParent: productChildren.length > 0,
      isOrphan: false,
    });
  });

  // Find orphaned children (parent doesn't exist or is archived)
  const orphanedChildren = children.filter(child => {
    const parent = products.find(p => p.id === child.parentProductId);
    // Orphaned if parent doesn't exist or parent is archived
    return !parent || parent.isArchived;
  });

  // Add orphaned children as standalone products
  orphanedChildren.forEach(child => {
    groups.push({
      product: child,
      children: [],
      isParent: false,
      isOrphan: true,
    });
  });

  return groups;
}

/**
 * Sorts product groups by a specific field
 * Children always stay with their parent
 *
 * @param groups - Product groups to sort
 * @param sortBy - Field to sort by ('name', 'stock', 'category', etc.)
 * @param direction - Sort direction ('asc' or 'desc')
 * @param compareFn - Optional custom comparison function
 * @returns Sorted array of product groups
 */
export function sortProductGroups(
  groups: ProductGroup[],
  sortBy: string,
  direction: 'asc' | 'desc',
  compareFn?: (a: Product, b: Product, sortBy: string) => number
): ProductGroup[] {
  const sorted = [...groups].sort((a, b) => {
    if (compareFn) {
      const result = compareFn(a.product, b.product, sortBy);
      return direction === 'asc' ? result : -result;
    }

    // Default comparison logic
    let aValue: any;
    let bValue: any;

    switch (sortBy) {
      case 'name':
        aValue = a.product.name.toLocaleLowerCase('tr-TR');
        bValue = b.product.name.toLocaleLowerCase('tr-TR');
        break;
      case 'stock':
        aValue = a.product.stock;
        bValue = b.product.stock;
        break;
      case 'category':
        aValue = a.product.category.toLocaleLowerCase('tr-TR');
        bValue = b.product.category.toLocaleLowerCase('tr-TR');
        break;
      case 'cost':
        aValue = a.product.averageCost;
        bValue = b.product.averageCost;
        break;
      case 'price':
        aValue = a.product.salePrice;
        bValue = b.product.salePrice;
        break;
      case 'stockValue':
      case 'value':
        aValue = a.product.stock * a.product.averageCost;
        bValue = b.product.stock * b.product.averageCost;
        break;
      case 'stockStatus':
        // Priority: out of stock (0) > critical (1) > low (2) > normal (3)
        const getStockPriority = (product: Product) => {
          if (product.stock === 0) return 0;
          if (product.minStockLevel && product.stock <= product.minStockLevel) return 1;
          if (product.minStockLevel && product.stock <= product.minStockLevel * 1.5) return 2;
          return 3;
        };
        aValue = getStockPriority(a.product);
        bValue = getStockPriority(b.product);
        break;
      default:
        return 0;
    }

    if (aValue < bValue) return direction === 'asc' ? -1 : 1;
    if (aValue > bValue) return direction === 'asc' ? 1 : -1;
    return 0;
  });

  return sorted;
}

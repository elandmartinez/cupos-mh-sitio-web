import { DollarSign, Plus, RefreshCw, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { activateOnEnterOrSpace } from '../helpers/keyboard';
import { useTranslation } from 'react-i18next';
import { useProducts } from '../hooks/useProducts';
import { useProductImages } from '../hooks/useProductImages';
import { useClientPurchases } from '../hooks/useClientPurchases';
import { usePresent } from '../hooks/usePresent';
import { useFormatters } from '../hooks/useFormatters';
import { useAuth } from '../context/authContext';
import ConfirmModal from './confirmModal';
import ProductImage from './productImage';
import Modal from './modal';
import SalesSection from './salesSection';
import CustomArticlesSection from './customArticlesSection';
import AdminPanel from './adminPanel';
import EmptyState from './emptyState';
import { DateInput, LanguageSwitch, Pagination, SkeletonCard, SkeletonCardGrid } from './ui';
import monsterHighLogo from "../../public/monster-high-logo-192.webp";

import type { Product, CreateProductInput } from "../hooks/useProducts"
import type { CreateClientPurchaseInput, ClientPurchaseWithProduct } from "../hooks/useClientPurchases"

// The two heaviest dialogs on this screen are only reachable after a tap, so
// their code is split out of the island's first-load chunk. Vite emits each as
// its own `_astro/*.js` file, fetched on first open — static hosting either way,
// just less JavaScript before the panel appears. `usePresent` already gates
// mounting, so the Suspense fallback is a shape that is effectively never
// painted; it exists because a boundary must have one.
const PurchasesModal = lazy(() => import('./purchasesModal'));
const ProductDetailModal = lazy(() => import('./productDetailModal'));
const ClientPurchaseModal = lazy(() => import('./clientPurchaseModal'));

const emptyFormData: CreateProductInput = {
  name: '',
  description: '',
  value: 0,
  stock: 0,
  release_date: '',
};

// The three top-level views the admin can switch between: products + their
// purchases, custom article orders, and user management. The order here is also
// the arrow-key order in the tab strip.
type TabKey = 'products' | 'orders' | 'admin';
const TAB_ORDER: TabKey[] = ['products', 'orders', 'admin'];

// The active tab is mirrored in the URL query string so a reload (or a shared
// link) lands back on the same section instead of resetting to "products".
const TAB_PARAM = 'tab';

function readTabFromUrl(): TabKey {
  const param = new URLSearchParams(window.location.search).get(TAB_PARAM);
  return param === 'orders' || param === 'admin' ? param : 'products';
}

function writeTabToUrl(tab: TabKey): void {
  const url = new URL(window.location.href);
  if (tab === 'products') url.searchParams.delete(TAB_PARAM);
  else url.searchParams.set(TAB_PARAM, tab);
  window.history.replaceState(null, '', url);
}

type ProductsView = 'catalog' | 'sold';
const PRODUCTS_VIEWS: ProductsView[] = ['catalog', 'sold'];
const VIEW_PARAM = 'view';

export default function Dashboard() {
  const { t } = useTranslation();
  // Money in the panel follows the interface language (see helpers/currency).
  const { formatCurrency } = useFormatters();
  const { products, loading, error, page, setPage, totalCount, pageSize, addProduct, updateProduct, deleteProduct, fetchProducts } = useProducts();
  const { uploadProductImage, renameProductImage, deleteProductImage, getSignedUrl } = useProductImages();
  const {
    purchasesByProduct,
    allPurchases,
    loading: purchasesLoading,
    error: purchasesError,
    fetchPurchasesForProducts,
    fetchAllPurchases,
    addPurchase,
    updatePurchase,
    deletePurchase,
    applyPurchaseUpdate,
  } = useClientPurchases();
  const { user, signOut } = useAuth();

  const [isEditing, setIsEditing] = useState<Product | null>(null);
  // The three dialogs on this screen each own a presence window rather than a
  // boolean, so they stay mounted long enough to animate out (see usePresent).
  const formDialog = usePresent();
  const [formData, setFormData] = useState<CreateProductInput>(emptyFormData);
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [currentImageVisible, setCurrentImageVisible] = useState(true);
  // Bumped after any upload/rename/delete so <img> tags re-fetch instead of
  // showing a browser-cached copy of a since-replaced/removed image.
  const [imageVersion, setImageVersion] = useState(0);
  const purchasesDialog = usePresent<Product>();
  const deleteProductDialog = usePresent<Product>();
  // Tapping a product card opens this. The cards carry no controls of their
  // own, so this dialog is also where "Compras", "Editar" and "Eliminar" live.
  const detailDialog = usePresent<Product>();
  // Editing a purchase straight from the sales list — no product hop.
  const editPurchaseDialog = usePresent<ClientPurchaseWithProduct>();

  // Which section is showing, and refs to the tab buttons for the roving
  // arrow-key focus (the ARIA tabs pattern). The initial tab is read from the
  // URL query string, so a reload stays on the same section.
  const [activeTab, setActiveTabState] = useState<TabKey>(readTabFromUrl);
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({
    products: null,
    orders: null,
    admin: null,
  });

  // The products tab's inner view, kept in the URL like the tab itself.
  const [productsView, setProductsViewState] = useState<ProductsView>(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get(VIEW_PARAM) === 'sold'
      ? 'sold'
      : 'catalog'
  );
  const viewRefs = useRef<Record<ProductsView, HTMLButtonElement | null>>({
    catalog: null,
    sold: null,
  });
  const setProductsView = (next: ProductsView) => {
    setProductsViewState(next);
    const url = new URL(window.location.href);
    if (next === 'catalog') url.searchParams.delete(VIEW_PARAM);
    else url.searchParams.set(VIEW_PARAM, next);
    window.history.replaceState(null, '', url);
  };
  // Two tabs: either arrow goes to the other one; Home/End jump to an end.
  const handleViewKeyDown = (e: React.KeyboardEvent, view: ProductsView) => {
    const other: ProductsView = view === 'catalog' ? 'sold' : 'catalog';
    const next: ProductsView | null =
      e.key === 'ArrowRight' || e.key === 'ArrowLeft'
        ? other
        : e.key === 'Home'
          ? 'catalog'
          : e.key === 'End'
            ? 'sold'
            : null;
    if (!next || next === view) return;
    e.preventDefault();
    viewRefs.current[next]?.focus();
    setProductsView(next);
  };

  // Selecting a tab also rewrites the URL, so the current section survives a
  // reload and can be shared as a link. `replaceState` keeps each tab switch
  // out of the browser's back/forward history.
  const setActiveTab = (next: TabKey) => {
    setActiveTabState(next);
    writeTabToUrl(next);
  };

  // Bumped by a tab's reload button to re-run that tab's fetch. Orders and admin
  // own their hooks inside their own components, so the parent just increments a
  // token the child watches instead of reaching into its state.
  const [ordersRefreshToken, setOrdersRefreshToken] = useState(0);
  const [adminRefreshToken, setAdminRefreshToken] = useState(0);

  // Arrow keys move between tabs and select as they go (automatic activation);
  // Home/End jump to either end.
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, key: TabKey) => {
    const index = TAB_ORDER.indexOf(key);
    let next: TabKey | null = null;
    if (e.key === 'ArrowRight') next = TAB_ORDER[(index + 1) % TAB_ORDER.length];
    else if (e.key === 'ArrowLeft') next = TAB_ORDER[(index - 1 + TAB_ORDER.length) % TAB_ORDER.length];
    else if (e.key === 'Home') next = TAB_ORDER[0];
    else if (e.key === 'End') next = TAB_ORDER[TAB_ORDER.length - 1];
    if (next && next !== key) {
      e.preventDefault();
      tabRefs.current[next]?.focus();
      setActiveTab(next);
    }
  };

  // Keep purchase counts in sync with the product list
  useEffect(() => {
    if (products.length > 0) {
      fetchPurchasesForProducts(products.map((product) => product.id));
    }
  }, [products, fetchPurchasesForProducts]);

  // "Mis ventas" spans every product, so it is read once on mount — and again
  // from the refresh button, since a deleted product's purchases cascade away
  // in the database rather than through the hook.
  useEffect(() => {
    fetchAllPurchases();
  }, [fetchAllPurchases]);

  // Re-fetch the product page whenever the pagination page changes. This fires
  // on mount too (briefly duplicating the hook's own first fetch) — harmless.
  useEffect(() => {
    fetchProducts(page);
  }, [page, fetchProducts]);

  // Drop the product form's fields once its dialog has actually gone. Doing it
  // in `closeForm` instead would empty the form while it is still on screen,
  // halfway through animating out.
  useEffect(() => {
    if (formDialog.isPresent) return;
    setIsEditing(null);
    setFormData(emptyFormData);
    setPendingImagePreview((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
    setPendingImage(null);
  }, [formDialog.isPresent]);

  const handleRefresh = () => {
    // Re-fetching the products re-runs the effect above, so the per-product
    // purchase counts come along for free.
    fetchProducts(page);
    fetchAllPurchases();
  };

  const handleAddPurchase = async (input: CreateClientPurchaseInput) => {
    const result = await addPurchase(input);
    // An insert carries no joined product, so re-read the list to show the
    // product the new sale belongs to.
    if (result.data) await fetchAllPurchases();
    return result;
  };

  // Section header summaries: what is still owed, and how big the catalogue is.
  const salesMeta = useMemo(() => {
    if (allPurchases.length === 0) return undefined;

    const pending = allPurchases.filter((purchase) => !purchase.is_fully_paid);
    if (pending.length === 0) return t('summary.allPaid');

    const owed = pending.reduce((total, purchase) => {
      const totalOwed = (purchase.agreed_fees ?? 0) + (purchase.extra_charges_total ?? 0);
      return total + Math.max(0, totalOwed - (purchase.amount_paid_so_far ?? 0));
    }, 0);

    // One phrase, not a joined string: English and Spanish inflect differently,
    // so only i18next's plural rules can decide the wording here.
    return t('summary.owed', { count: pending.length, amount: formatCurrency(owed) });
  }, [allPurchases, t, formatCurrency]);

  const productsMeta = loading ? undefined : t('products.count', { count: products.length });

  // One primary action per screen: while the empty state owns the "Nuevo
  // producto" button, the page header must not render a second identical one.
  const showProductsEmptyState = !loading && products.length === 0;

  const bumpImageVersion = () => setImageVersion((v) => v + 1);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'value' || name === 'stock' ? (value ? parseInt(value, 10) : null) : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isEditing) {
      const { data: updated } = await updateProduct(isEditing.id, formData);
      if (updated) {
        if (updated.name !== isEditing.name) {
          await renameProductImage(isEditing, updated);
        }
        if (pendingImage) {
          await uploadProductImage(updated, pendingImage);
        }
        if (updated.name !== isEditing.name || pendingImage) bumpImageVersion();
      }
    } else {
      const { data: created } = await addProduct(formData);
      if (created && pendingImage) {
        await uploadProductImage(created, pendingImage);
        bumpImageVersion();
      }
    }

    closeForm();
  };

  const handleOpenNewForm = () => {
    setIsEditing(null);
    setFormData(emptyFormData);
    clearPendingImage();
    formDialog.open();
  };

  const handleEditClick = (product: Product) => {
    setIsEditing(product);
    setFormData({
      name: product.name || '',
      description: product.description || '',
      value: product.value || 0,
      stock: product.stock ?? 0,
      release_date: product.release_date || '',
    });
    clearPendingImage();
    setCurrentImageVisible(true);
    formDialog.open();
  };

  // Starting the exit is all this does now — the fields are cleared by the
  // effect above, once the dialog has gone.
  const closeForm = () => formDialog.close();

  const clearPendingImage = () => {
    setPendingImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingImage(null);
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow selecting the same file again later
    if (!file) return;
    // Create the object URL outside the state updater — updater functions must
    // be pure, and `createObjectURL` is a side effect that would otherwise leak
    // a fresh blob every time React re-runs the updater.
    const nextUrl = URL.createObjectURL(file);
    setPendingImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setPendingImage(file);
  };

  const handleDeleteCurrentImage = async () => {
    if (!isEditing) return;
    await deleteProductImage(isEditing);
    setCurrentImageVisible(false);
    bumpImageVersion();
  };

  const handleDeleteProduct = async (product: Product) => {
    await deleteProductImage(product);
    await deleteProduct(product.id);
    // The product's purchases cascade away in the database, so the sales list
    // has to be re-read rather than patched locally.
    await fetchAllPurchases();
  };

  const handleRequestDeleteProduct = (product: Product) => deleteProductDialog.open(product);

  const handleCancelDeleteProduct = () => deleteProductDialog.close();

  const handleConfirmDeleteProduct = async () => {
    const product = deleteProductDialog.value;
    if (!product) return;
    deleteProductDialog.close();
    // The confirm is opened from the product's detail dialog, which is now
    // showing something that no longer exists.
    if (detailDialog.value?.id === product.id) detailDialog.close();
    await handleDeleteProduct(product);
  };

  const handleOpenPurchases = (product: Product) => purchasesDialog.open(product);

  const handleClosePurchases = () => purchasesDialog.close();

  const handleOpenDetails = (product: Product) => detailDialog.open(product);

  const handleCloseDetails = () => detailDialog.close();

  const handleOpenPurchase = (purchase: ClientPurchaseWithProduct) =>
    editPurchaseDialog.open(purchase);

  // Bound to consts so the narrowing survives into the JSX below.
  const productForPurchases = purchasesDialog.value;
  const productToDelete = deleteProductDialog.value;

  // The detail dialog reads the catalogue instead of its own snapshot, so an
  // edit saved from inside it is visible the moment the form closes. The
  // `usePresent` value is the fallback: it is what keeps the dialog on screen
  // through its exit even when the product it was showing has just been deleted.
  const detailProductId = detailDialog.value?.id ?? null;
  const detailProduct =
    detailProductId === null
      ? null
      : products.find((product) => product.id === detailProductId) ?? detailDialog.value;

  return (
    <div className="pageContainer">
      <header className="topBar">
        <img
          src={monsterHighLogo.src}
          alt="Monster High"
          className="topBarLogo"
          width="192"
          height="192"
        />
        <span className="userEmail" title={user?.email ?? undefined}>
          {user?.email}
        </span>
        <LanguageSwitch />
        <button type="button" onClick={signOut} className="btnGhost">
          {t('nav.signOut')}
        </button>
      </header>

      <main className="mainContent">
        <div className="pageHeader">
          <div className="pageHeaderText">
            <h1 className="title">{t('nav.dashboardTitle')}</h1>
            <p className="textMuted">{t('nav.dashboardSubtitle')}</p>
          </div>
        </div>

        {/* Two mutually exclusive views. The tabs own the switch; `aria-selected`
            is the state, and the inactive panel rests `hidden` so its collapse
            state and (for orders) its data survive a round-trip. */}
        <div className="tabList" role="tablist" aria-label={t('nav.tabsAria')}>
          <button
            type="button"
            role="tab"
            id="tab-products"
            ref={(el) => {
              tabRefs.current.products = el;
            }}
            aria-selected={activeTab === 'products'}
            aria-controls="tabpanel-products"
            className="tab"
            onClick={() => setActiveTab('products')}
            onKeyDown={(e) => handleTabKeyDown(e, 'products')}
          >
            {t('nav.tabProducts')}
          </button>
          <button
            type="button"
            role="tab"
            id="tab-orders"
            ref={(el) => {
              tabRefs.current.orders = el;
            }}
            aria-selected={activeTab === 'orders'}
            aria-controls="tabpanel-orders"
            className="tab"
            onClick={() => setActiveTab('orders')}
            onKeyDown={(e) => handleTabKeyDown(e, 'orders')}
          >
            {t('nav.tabOrders')}
          </button>
          <button
            type="button"
            role="tab"
            id="tab-admin"
            ref={(el) => {
              tabRefs.current.admin = el;
            }}
            aria-selected={activeTab === 'admin'}
            aria-controls="tabpanel-admin"
            className="tab"
            onClick={() => setActiveTab('admin')}
            onKeyDown={(e) => handleTabKeyDown(e, 'admin')}
          >
            {t('nav.tabAdmin')}
          </button>
        </div>

        <div
          id="tabpanel-products"
          role="tabpanel"
          aria-labelledby="tab-products"
          className="tabPanel"
          hidden={activeTab !== 'products'}
        >
          <div className="tabToolbar">
            <button
              type="button"
              onClick={handleRefresh}
              className="btnIcon btnRefresh"
              aria-label={t('nav.refreshProductsAria')}
              title={t('nav.refresh')}
            >
              <RefreshCw size={20} aria-hidden="true" />
            </button>
          </div>

          {/* A failure that blocks the panel is a banner above it, never a toast:
              it stays on screen, names what failed and offers the retry. */}
          {error && (
            <div className="banner banner--danger dashboardBanner" role="alert">
              <p>{error}</p>
              <button type="button" onClick={handleRefresh} className="btnSecondary">
                {t('common.retry')}
              </button>
            </div>
          )}

          <div className="tabList subTabList" role="tablist" aria-label={t('products.viewsAria')}>
            {PRODUCTS_VIEWS.map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                id={`tab-${view}`}
                ref={(el) => {
                  viewRefs.current[view] = el;
                }}
                aria-selected={productsView === view}
                aria-controls={`tabpanel-${view}`}
                tabIndex={productsView === view ? 0 : -1}
                className="tab"
                onClick={() => setProductsView(view)}
                onKeyDown={(e) => handleViewKeyDown(e, view)}
              >
                {t(view === 'catalog' ? 'products.viewCatalog' : 'products.viewSold')}
              </button>
            ))}
          </div>

          <div
            id="tabpanel-catalog"
            role="tabpanel"
            aria-labelledby="tab-catalog"
            className="tabPanel"
            hidden={productsView !== 'catalog'}
          >
              {productsMeta && <p className="viewMeta">{productsMeta}</p>}
              {loading && products.length === 0 ? (
                /* First load only: the grid keeps its shape so nothing jumps when
                   the real cards arrive. A refresh leaves the products on screen,
                   which is what tells them apart from a blank first paint. */
                <SkeletonCardGrid label={t('products.loading')} />
              ) : showProductsEmptyState ? (
                <EmptyState
                  art="products"
                  title={t('products.emptyTitle')}
                  body={t('products.emptyBody')}
                  action={
                    <button
                      type="button"
                      onClick={handleOpenNewForm}
                      className="btnPrimary"
                      aria-haspopup="dialog"
                    >
                      <Plus size={16} aria-hidden="true" /> {t('products.new')}
                    </button>
                  }
                />
              ) : (
                <>
                  <div className="pageHeaderActions" style={{ marginBottom: 'var(--space-12)' }}>
                    <button
                      type="button"
                      onClick={handleOpenNewForm}
                      className="btnPrimary"
                      aria-haspopup="dialog"
                    >
                      <Plus size={16} aria-hidden="true" /> {t('products.new')}
                    </button>
                  </div>
                  <div className="productsGrid">
                    {products.map((product) => {
                      // No key yet (or a fetch in flight) means "not known", so
                      // the card claims nothing about purchases until then.
                      const loadedPurchases =
                        purchasesLoading || purchasesError
                          ? undefined
                          : purchasesByProduct[product.id];
                      const awaiting = loadedPurchases?.filter((p) => !p.is_fully_paid).length ?? 0;
                      // The card carries no controls: it is one tap target that opens
                      // the product's dialog, which is where every action lives. It is
                      // a semantic container with `role="button"` (a real <button>
                      // can't hold <div>/<p> children), so Enter/Space activate it.
                      return (
                        <article
                          key={product.id}
                          className="card productCard"
                          role="button"
                          tabIndex={0}
                          onClick={() => handleOpenDetails(product)}
                          onKeyDown={activateOnEnterOrSpace}
                          aria-haspopup="dialog"
                        >
                          <div className="productMedia">
                            <ProductImage
                              product={product}
                              imageVersion={imageVersion}
                              getSignedUrl={getSignedUrl}
                              className="productImage"
                            />
                          </div>
                          <div className="productCardBody">
                            <p className="productName">{product.name}</p>
                            {product.description && (
                              <p className="productDescription">{product.description}</p>
                            )}
                            <div className="productCardMeta">
                              <p className="productValue">
                                <DollarSign size={16} aria-hidden="true" className="productValueIcon" />
                                <span className="visuallyHidden">{t('products.value')}</span>
                                {formatCurrency(product.value)}
                              </p>
                              {loadedPurchases && (
                                <p className="productPurchases">
                                  {t('products.purchasesCount', { count: loadedPurchases.length })}
                                </p>
                              )}
                            </div>
                            {loadedPurchases && (
                              <p className="productStatusLine">
                                {loadedPurchases.length === 0
                                  ? t('products.statusNone')
                                  : awaiting > 0
                                    ? t('products.statusAwaiting', { count: awaiting })
                                    : t('products.statusAllPaid')}
                              </p>
                            )}
                            <p className="productStock">
                              {t('products.stockCount', { count: product.stock ?? 0 })}
                            </p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
              <Pagination page={page} totalPages={Math.ceil(totalCount / pageSize)} onPageChange={setPage} />
          </div>

          <div
            id="tabpanel-sold"
            role="tabpanel"
            aria-labelledby="tab-sold"
            className="tabPanel"
            hidden={productsView !== 'sold'}
          >
              {salesMeta && <p className="viewMeta">{salesMeta}</p>}
              <SalesSection
                purchases={allPurchases}
                loading={purchasesLoading}
                error={purchasesError}
                onRetry={handleRefresh}
                onOpenPurchase={handleOpenPurchase}
              />
          </div>
        </div>

        <div
          id="tabpanel-orders"
          role="tabpanel"
          aria-labelledby="tab-orders"
          className="tabPanel"
          hidden={activeTab !== 'orders'}
        >
          <div className="tabToolbar">
            <button
              type="button"
              onClick={() => setOrdersRefreshToken((v) => v + 1)}
              className="btnIcon btnRefresh"
              aria-label={t('nav.refreshOrdersAria')}
              title={t('nav.refresh')}
            >
              <RefreshCw size={20} aria-hidden="true" />
            </button>
          </div>
          <CustomArticlesSection refreshToken={ordersRefreshToken} />
        </div>

        <div
          id="tabpanel-admin"
          role="tabpanel"
          aria-labelledby="tab-admin"
          className="tabPanel"
          hidden={activeTab !== 'admin'}
        >
          <div className="tabToolbar">
            <button
              type="button"
              onClick={() => setAdminRefreshToken((v) => v + 1)}
              className="btnIcon btnRefresh"
              aria-label={t('nav.refreshAdminAria')}
              title={t('nav.refresh')}
            >
              <RefreshCw size={20} aria-hidden="true" />
            </button>
          </div>
          <AdminPanel refreshToken={adminRefreshToken} />
        </div>
      </main>

      {/* The detail dialog is rendered first so the dialogs its own actions open
          (the form, the purchases list, the delete confirm) come later in the
          document and are therefore the ones answering Escape and Tab — the
          same nesting `PurchasesModal` uses for its add/edit form. */}
      {detailProduct && (
        <Suspense fallback={<SkeletonCard />}>
          <ProductDetailModal
            product={detailProduct}
            purchaseCount={(purchasesByProduct[detailProduct.id] || []).length}
            imageVersion={imageVersion}
            getSignedUrl={getSignedUrl}
            onClose={handleCloseDetails}
            closing={detailDialog.isClosing}
            onEdit={handleEditClick}
            onDelete={handleRequestDeleteProduct}
            onOpenPurchases={handleOpenPurchases}
          />
        </Suspense>
      )}

      {formDialog.isPresent && (
        <Modal
          labelledBy="productFormTitle"
          onClose={closeForm}
          closing={formDialog.isClosing}
        >
          <div className="formCardHeader">
            <h2 id="productFormTitle">
              {isEditing ? t('products.editTitle') : t('products.createTitle')}
            </h2>
              <button
                type="button"
                onClick={closeForm}
                className="btnIcon btnClose"
                aria-label={t('products.closeFormAria')}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

          <form onSubmit={handleSubmit} className="form">
            <div className="fieldGroup">
              <label className="label" htmlFor="productName">
                {t('products.name')}
              </label>
              <input
                id="productName"
                type="text"
                name="name"
                value={formData.name || ''}
                onChange={handleInputChange}
                autoComplete="off"
                required
                className="input"
              />
            </div>

            <div className="fieldGroup">
              <label className="label" htmlFor="productDescription">
                {t('products.description')}
              </label>
              <textarea
                id="productDescription"
                name="description"
                value={formData.description || ''}
                onChange={handleInputChange}
                className="textarea"
              />
            </div>

            <div className="fieldGroup">
              <label className="label" htmlFor="productValue">
                {t('products.value')}
              </label>
              <input
                id="productValue"
                type="number"
                name="value"
                inputMode="numeric"
                min="0"
                value={formData.value ?? ''}
                onChange={handleInputChange}
                className="input"
              />
            </div>

            <div className="fieldGroup">
              <label className="label" htmlFor="productStock">
                {t('products.stock')}
              </label>
              <input
                id="productStock"
                type="number"
                name="stock"
                inputMode="numeric"
                min="0"
                value={formData.stock ?? ''}
                onChange={handleInputChange}
                className="input"
              />
            </div>

            <div className="fieldGroup">
              <label className="label" htmlFor="productReleaseDate">
                {t('products.releaseDate')}
              </label>
              <DateInput
                id="productReleaseDate"
                value={formData.release_date || ''}
                onChange={(iso) => setFormData((prev) => ({ ...prev, release_date: iso }))}
                className="input"
              />
            </div>

            <div className="fieldGroup">
              <label className="label" htmlFor="productImage">
                {t('products.image')}
              </label>
              <input
                id="productImage"
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="fileInput"
              />
              <p className="fieldHint">{t('products.imageHint')}</p>

              {(pendingImage || (isEditing && currentImageVisible)) && (
                <div className="imagePreviewGrid">
                  {isEditing && currentImageVisible && !pendingImage && (
                    <div className="imagePreviewItem">
                      <ProductImage
                        product={isEditing}
                        imageVersion={imageVersion}
                        getSignedUrl={getSignedUrl}
                        onMissing={() => setCurrentImageVisible(false)}
                      />
                      <div className="imagePreviewActions">
                        <button
                          type="button"
                          onClick={handleDeleteCurrentImage}
                          className="imageRemoveBtn"
                          aria-label={t('products.removeCurrentImageAria')}
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  {pendingImage && pendingImagePreview && (
                    <div className="imagePreviewItem imagePreviewItemPending">
                      <img src={pendingImagePreview} alt="" width="200" height="200" />
                      <div className="imagePreviewActions">
                        <button
                          type="button"
                          onClick={clearPendingImage}
                          className="imageRemoveBtn"
                          aria-label={t('products.discardSelectedImageAria')}
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="buttonGroup">
              <button type="button" onClick={closeForm} className="btnSecondary">
                {t('common.cancel')}
              </button>
              <button type="submit" className="btnPrimary">
                {isEditing ? t('common.saveChanges') : t('products.create')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {productForPurchases && (
        <Suspense fallback={<SkeletonCard />}>
          <PurchasesModal
            product={productForPurchases}
            purchases={purchasesByProduct[productForPurchases.id] || []}
            onClose={handleClosePurchases}
            closing={purchasesDialog.isClosing}
            addPurchase={handleAddPurchase}
            updatePurchase={updatePurchase}
            deletePurchase={deletePurchase}
            applyPurchaseUpdate={applyPurchaseUpdate}
          />
        </Suspense>
      )}

      {editPurchaseDialog.value && (
        <Suspense fallback={<SkeletonCard />}>
          <ClientPurchaseModal
            product={editPurchaseDialog.value.product}
            purchase={editPurchaseDialog.value}
            onClose={editPurchaseDialog.close}
            closing={editPurchaseDialog.isClosing}
            updatePurchase={updatePurchase}
            deletePurchase={deletePurchase}
            applyPurchaseUpdate={applyPurchaseUpdate}
          />
        </Suspense>
      )}

      {productToDelete && (
        <ConfirmModal
          title={t('products.deleteTitle')}
          message={t('products.deleteMessage', { name: productToDelete.name })}
          confirmLabel={t('products.deleteConfirm')}
          cancelLabel={t('common.cancel')}
          onConfirm={handleConfirmDeleteProduct}
          onCancel={handleCancelDeleteProduct}
          closing={deleteProductDialog.isClosing}
        />
      )}
    </div>
  );
}

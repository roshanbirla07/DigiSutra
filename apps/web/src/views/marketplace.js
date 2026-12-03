import { renderAvatar } from "./avatar.js";
import { APP, COPY, ROUTES } from "../constants/app.js";
import { escapeHtml, money, date, productCover, renderProductCard, statusLabel } from "./helpers.js";
import { getBlogPost, publicHero, publicPageContent } from "./public-pages.js";

function sellerDestination(session) {
  return statefulSeller(session) ? ROUTES.seller : ROUTES.becomeSeller;
}

function header(session) {
  const identity = session?.first_name || session?.username || "Account";
  const account = session
    ? `<a class="avatar-link" href="${ROUTES.settings}" data-link aria-label="Account settings for ${escapeHtml(identity)}">${renderAvatar(session)}<span>${escapeHtml(identity)}</span></a>`
    : `<a class="header-login" href="${ROUTES.auth}" data-link>Log in</a>`;
  const path = typeof window === "undefined" ? "" : window.location.pathname.replace(/\/$/, "");
  const links = [[ROUTES.catalog, "Discover"], [ROUTES.blog, "Blog"], [ROUTES.pricing, "Pricing"], [ROUTES.features, "Features"], [ROUTES.about, "About"]];
  const navLinks = links.map(([href, label]) => {
    const current = path === href || (href === ROUTES.catalog && !path) || (href === ROUTES.blog && path.startsWith(ROUTES.blog + "/"));
    return `<a href="${href}" data-link ${current ? 'aria-current="page"' : ""}>${label}</a>`;
  }).join("");
  const libraryLink = session ? `<a class="header-library" href="${ROUTES.library}" data-link ${path === ROUTES.library ? 'aria-current="page"' : ""}>My library</a>` : "";
  return `<header class="site-header">
    <a class="wordmark" href="${ROUTES.home}" data-link><strong>${APP.name}<span aria-hidden="true">✱</span></strong></a>
    <nav class="site-nav" aria-label="Main navigation">${navLinks}</nav>
    <div class="header-actions">
      ${libraryLink}${account}
      <details class="mobile-nav"><summary aria-label="Navigation menu"><span aria-hidden="true">☰</span></summary><nav aria-label="Mobile navigation">${navLinks}${libraryLink}</nav></details>
      <a class="header-sell" href="${sellerDestination(session)}" data-link>${statefulSeller(session) ? "Seller studio" : "Start selling"}</a>
    </div>
  </header>`;
}

export function publicPage({ session, path, filter, slug }) {
  const post = slug && getBlogPost(slug);
  if (path === "article" && !post) {
    return pageState({ session, title: "Article not found", message: "Check the address or use the Blog link to choose another article." });
  }
  const layout = post ? "page editorial-page" : "marketing-page";
  return `${header(session)}<main class="${layout}">${publicPageContent({ path, filter, post, sellUrl: sellerDestination(session) })}</main>${footer(!post)}`;
}

function statefulSeller(session) { return [APP.roles.seller, APP.roles.admin].includes(session?.user_type); }

function workspaceSidebar(active, admin = false, applicant = false) {
  const links = admin
    ? [["applications", "Seller applications", ROUTES.adminSellerApplications], ["settings", "Account settings", ROUTES.settings]]
    : applicant
      ? [["application", "Application", ROUTES.becomeSeller], ["products", "Products", ROUTES.sellerProducts], ["settings", "Account", ROUTES.settings]]
      : [["overview", "Overview", ROUTES.seller], ["products", "Products", ROUTES.sellerProducts], ["payouts", "Payouts", ROUTES.sellerPayouts], ["settings", "Account", ROUTES.settings]];
  return `<aside class="workspace-sidebar"><div><span class="sidebar-label">${admin ? "Administration" : "Creator workspace"}</span><nav aria-label="Workspace navigation">${links.map(([key, label, href]) => `<a class="${active === key ? "active" : ""}" ${active === key ? 'aria-current="page"' : ""} href="${href}" data-link><span class="nav-dot"></span>${label}</a>`).join("")}</nav></div><a class="sidebar-help" href="${ROUTES.settings}" data-link>Account <span>→</span></a></aside>`;
}

function workspaceShell({ session, active, content, admin = false, applicant = false }) {
  return `${header(session)}<div class="workspace-shell">${workspaceSidebar(active, admin, applicant)}<main class="workspace-main">${content}</main></div>`;
}

function marketplaceHero() {
  return publicHero({ title: "Discover digital products from independent creators.", tone: "pink", illustration: "market" });
}

function productSkeletons() {
  return Array.from({ length: 4 }, () => `<div class="product-skeleton" aria-hidden="true"><div class="skeleton-cover"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`).join("");
}

function productsUnavailable() {
  return `<div class="full-width empty-products" role="alert"><h3>Products are unavailable right now.</h3><p>Check your connection and try again.</p><button class="button button-secondary" type="button" data-retry-products>Try again</button></div>`;
}

export function home({ session, products, loading = false, error = "" }) {
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))].slice(0, 6);
  const cards = loading ? productSkeletons()
    : error ? productsUnavailable()
      : products.slice(0, 4).map(renderProductCard).join("") || `<div class="full-width empty-products"><h3>No products yet</h3><p>${COPY.emptyProducts}</p></div>`;
  return `${header(session)}<main class="page home-page">
    ${marketplaceHero()}
    <div class="marketplace-toolbar">
      <nav class="filter-chips" aria-label="Product categories">
        <a href="${ROUTES.catalog}" data-link aria-current="true">All</a>
        ${categories.map((category) => `<button type="button" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join("")}
      </nav>
      <form class="catalog-search" data-home-search role="search">
        <label for="homeSearch" class="visually-hidden">Search digital products</label>
        <input id="homeSearch" name="q" type="search" placeholder="Search digital products" />
        <button class="search-clear" type="button" data-clear-input aria-label="Clear search" hidden>×</button>
        <button class="button button-primary" type="submit">Search</button>
      </form>
    </div>
    <section class="home-featured">
      <div class="section-heading"><h2>Explore products</h2><a class="button button-secondary" href="${ROUTES.catalog}" data-link>See all products</a></div>
      <div class="product-grid" ${loading ? 'aria-busy="true" aria-label="Loading products"' : ""}>${cards}</div>
    </section>
  </main>${footer()}`;
}

export function catalog({ session, products, availableProducts = products, query = "", category = "all", error = "" }) {
  const categories = ["all", ...new Set(availableProducts.map((p) => p.category).filter(Boolean))];
  const empty = error ? productsUnavailable() : `<div class="full-width empty-products"><h3>${query || category !== "all" ? "No matches yet." : "New work is on its way."}</h3><p>${query || category !== "all" ? "Try another search or category." : COPY.emptyProducts}</p>${query || category !== "all" ? `<button class="button button-secondary" type="button" data-reset-catalog>Show all products</button>` : ""}</div>`;
  return `${header(session)}<main class="page catalog-page">${marketplaceHero()}<form class="catalog-toolbar" data-catalog-form role="search"><label class="search-field"><span aria-hidden="true">⌕</span><input name="q" value="${escapeHtml(query)}" placeholder="Search guides, templates, prompts…" aria-label="Search products" /><button class="search-clear" type="button" data-clear-search aria-label="Clear search" ${query ? "" : "hidden"}>×</button></label><label class="visually-hidden" for="catalogCategory">Category</label><select id="catalogCategory" name="category">${categories.map((item) => `<option value="${escapeHtml(item)}" ${item === category ? "selected" : ""}>${escapeHtml(item === "all" ? "All categories" : item)}</option>`).join("")}</select><button class="button button-primary" type="submit">Find products</button></form><section class="catalog-results"><div class="results-meta" aria-live="polite"><span>${error ? "Could not load products" : `${products.length} ${products.length === 1 ? "product" : "products"}`}</span></div><div class="product-grid">${error ? empty : products.map(renderProductCard).join("") || empty}</div></section></main>${footer()}`;
}

export function catalogLoading({ session }) {
  return `${header(session)}<main class="page catalog-page" aria-busy="true">${marketplaceHero()}
    <section class="catalog-results" aria-label="Loading products"><p class="results-meta" role="status">Loading products…</p><div class="product-grid">${productSkeletons()}</div></section>
  </main>${footer()}`;
}

export function detail({ session, product }) {
  if (!product) return `${header(session)}<main class="page">${notFound("Product not found", "This product may have been unpublished or moved.")}</main>${footer()}`;
  return `${header(session)}<main class="page detail-page">
    <nav class="product-breadcrumb" aria-label="Breadcrumb"><a href="${ROUTES.home}" data-link>Home</a><span aria-hidden="true">/</span><a href="${ROUTES.catalog}" data-link>Marketplace</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(product.title)}</span></nav>
    <section class="detail-grid">
      <div class="detail-content"><div class="detail-heading"><span class="eyebrow">${escapeHtml(product.category || "Digital product")}</span><h1>${escapeHtml(product.title)}</h1><p class="detail-byline creator-byline">${renderAvatar({ username: product.owner_username }, "creator-avatar")}<span>By ${escapeHtml(product.owner_username || "Independent creator")}</span></p></div><div class="detail-preview">${productCover(product)}<span class="preview-caption">${product.image_uri ? "Creator’s product preview" : "Illustrated cover · no creator preview available"}</span></div><section class="product-description"><h2>About this product</h2><p>${escapeHtml(product.description || "This creator has not added a description yet.")}</p></section></div>
      <aside class="purchase-panel" aria-labelledby="purchaseHeading"><span class="eyebrow">Digital resource</span><h2 id="purchaseHeading">Make it part of your work.</h2><p class="purchase-label">Product price</p><div class="detail-price">${escapeHtml(money(product.currency, product.price))}</div><button class="button button-primary button-wide" data-buy-product="${escapeHtml(product.uuid)}">${session ? "Get this product" : "Sign in to purchase"} <span aria-hidden="true">→</span></button><p class="purchase-help">Review your order before completing payment.</p><ul class="purchase-facts"><li><strong>Secure payment</strong><span>Checkout with Razorpay</span></li><li><strong>Your library</strong><span>Access after successful payment, subject to the product’s access limits</span></li><li><strong>Order support</strong><span>Contact the marketplace operator with your order reference for refund help</span></li></ul><a class="text-link" href="${ROUTES.catalog}" data-link>Continue exploring ↗</a></aside>
    </section></main>${footer()}`;
}

export function auth({ mode = "login" }) { mode = mode === "signup" ? "signup" : "login"; return `<main class="auth-page"><a class="wordmark auth-wordmark" href="${ROUTES.home}" data-link><strong>${APP.name}<span aria-hidden="true">✱</span></strong></a><section class="auth-layout"><div class="auth-message"><span class="eyebrow">Welcome to DigiSutra</span><h1>Your home for premium digital work.</h1><p>${COPY.authBody}</p><div class="auth-benefits"><span>⌁ Instant access to purchases</span><span>◇ Secure payments and private delivery</span><span>✦ Thoughtful products from real creators</span></div></div><div class="auth-card"><div class="auth-card-heading"><span class="eyebrow">Your account</span><h2>${mode === "login" ? "Welcome back" : "Create your account"}</h2><p>${mode === "login" ? "Sign in to continue to your library." : "Start discovering useful digital products."}</p></div><div class="auth-tabs"><button class="tab ${mode === "login" ? "active" : ""}" aria-pressed="${mode === "login"}" data-auth-mode="login">Sign in</button><button class="tab ${mode === "signup" ? "active" : ""}" aria-pressed="${mode === "signup"}" data-auth-mode="signup">Create account</button></div><form novalidate data-auth-form data-mode="${mode}">${mode === "signup" ? `<div class="form-row"><label>First name<input name="first_name" required /></label><label>Last name<input name="last_name" /></label></div>` : ""}<label>Username<input name="username" autocomplete="username" required /></label>${mode === "signup" ? `<label>Email<input name="email" type="email" required /></label>` : ""}<label>Password<input id="authPassword" name="password" type="password" autocomplete="${mode === "signup" ? "new-password" : "current-password"}" required /></label><button type="button" class="button button-ghost" data-toggle-password aria-controls="authPassword" aria-pressed="false">Show password</button><p class="form-error" data-form-error></p><button class="button button-primary button-wide" type="submit">${mode === "login" ? "Sign in securely" : "Create customer account"} <span>→</span></button></form><p class="form-note">Public accounts begin as customers. Seller access is reviewed separately.</p></div></section></main>`; }

export function library({ session, purchases }) {
  const rows = purchases.map((item) => {
    const order = item.order || {};
    const assets = (item.assets || []).filter((asset) => asset.asset_status === "verified");
    const granted = (item.access_records || []).some((record) => record.access_status === "granted");
    const ready = order.payment_status === "paid" && granted && assets.length > 0;
    return `<article class="library-row"><div class="library-cover">DS</div><div class="library-info"><h3>${escapeHtml(order.product_title || "Untitled product")}</h3><p>Purchased ${escapeHtml(date(order.created_on))}</p><small>Order ${escapeHtml(order.uuid || "Unavailable")}</small><p>For order or refund help, contact the marketplace operator with this reference.</p></div><span class="status">${escapeHtml(statusLabel(order.delivery_status))}</span><div class="download-actions">${ready ? assets.map((asset) => `<button class="button button-secondary" type="button" data-library-order="${escapeHtml(order.uuid)}" data-library-asset="${escapeHtml(asset.uuid)}">Download${assets.length > 1 ? ` ${escapeHtml(asset.original_filename || "file")}` : ""}</button>`).join("") : `<button class="button button-secondary" disabled>Not ready</button><p>${order.payment_status !== "paid" ? "Payment is not confirmed." : !granted ? "Download access is unavailable." : "The product file is not verified yet."}</p>`}</div></article>`;
  }).join("");
  return `${header(session)}<main class="page workspace-page"><div class="workspace-heading"><div><span class="eyebrow">Your workspace</span><h1>Library</h1><p>Your purchased work, kept close.</p></div><button class="button button-secondary" type="button" data-refresh-page>Refresh purchases</button></div><section class="library-list">${rows || `<div class="panel-card"><h3>Your library is waiting.</h3><p>Purchase a product and it will appear here with its access and order status.</p><a class="button button-primary" href="${ROUTES.catalog}" data-link>Browse products</a></div>`}</section></main>${footer()}`;
}

export function seller({ session, summary, products }) { const s = summary || {}; const content = `<div class="workspace-heading compact"><div><span class="eyebrow">Creator workspace</span><h1>Overview</h1><p>Here’s what is happening with your store.</p></div><a class="button button-primary" href="${ROUTES.sellerProductNew}" data-link>Add product <span>+</span></a></div><section class="metric-grid">${[["Gross sales", money(APP.defaultCurrency, s.gross_sales_amount)], ["Net earnings", money(APP.defaultCurrency, s.net_seller_amount)], ["Available for payout", money(APP.defaultCurrency, s.available_for_payout)], ["Products", s.products_count ?? 0]].map(([label, value], index) => `<article class="metric-card"><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${index < 3 ? "Updated from verified orders" : "In your catalogue"}</small></article>`).join("")}</section><section class="workspace-grid"><div class="panel-card"><div class="section-heading"><div><span class="eyebrow">Catalogue</span><h2>Your products</h2></div><a class="text-link" href="${ROUTES.sellerProducts}" data-link>View all →</a></div>${products.slice(0, 4).map((p) => `<div class="mini-row"><div>${productCover(p, true)}</div><div><strong>${escapeHtml(p.title)}</strong><span>${escapeHtml(p.category || "Digital product")}</span></div><span>${escapeHtml(money(p.currency, p.price))}</span></div>`).join("") || `<p class="muted">No products yet.</p>`}</div><div class="panel-card readiness-card"><span class="status-icon">${s.payout_ready && !s.payout_hold ? "✓" : "!"}</span><span class="eyebrow">Payout readiness</span><h2>${s.payout_hold ? "Payouts are on hold" : s.payout_ready ? "You’re ready to get paid" : "Complete your profile"}</h2><p>${s.payout_hold ? "An admin has placed a temporary hold on payouts." : s.payout_ready ? `${money(APP.defaultCurrency, s.available_for_payout)} is currently available for payout.` : "Finish KYC and fund-account validation before requesting payouts."}</p><a class="button button-secondary button-wide" href="${ROUTES.sellerPayouts}" data-link>Review payouts <span>→</span></a></div></section>`; return `${workspaceShell({ session, active: "overview", content })}${footer()}`; }

export function sellerProducts({ session, products, applicant = false }) { const content = `<div class="workspace-heading compact"><div><span class="eyebrow">Creator workspace</span><h1>Products</h1><p>${applicant ? "Build private drafts while your application is reviewed. Publishing unlocks when you're approved." : "View published products and resume unfinished uploads."}</p></div><a class="button button-primary" href="${ROUTES.sellerProductNew}" data-link>Add product <span>+</span></a></div><div class="table-toolbar table-toolbar-summary"><strong>Your catalogue</strong><span>${products.length} total products</span></div><div class="table-card"><div class="table-head"><span>Product</span><span>Category</span><span>Price</span><span>Status</span></div>${products.map((p) => `<div class="table-row"><div class="table-product">${productCover(p, true)}<span><strong>${escapeHtml(p.title)}</strong><small>${escapeHtml(p.description || "No description")}</small></span></div><span>${escapeHtml(p.category || "—")}</span><span>${escapeHtml(money(p.currency, p.price))}</span><span class="status status-${p.is_active && p.is_public ? "ready" : "draft"}">${p.is_active && p.is_public ? "Published" : "Draft"}</span>${!p.is_public ? `<a class="text-link" href="${ROUTES.sellerProductNew}?draft=${encodeURIComponent(p.uuid)}" data-link>Resume upload</a>` : ""}</div>`).join("") || `<p class="empty-table">No products yet.</p>`}</div>`; return `${workspaceShell({ session, active: "products", content, applicant })}${footer()}`; }

export function sellerProductNew({ session, product = null, applicant = false }) { const content = `<div class="workspace-heading compact"><div><span class="eyebrow">Product workflow</span><h1>Create product</h1><p>Add a new digital product to your store.</p></div></div><div class="panel-card form-panel"><div class="form-panel-heading"><span class="eyebrow">Product details</span><h2>What are you selling?</h2><p>Customers will see this information before purchase.</p></div><form novalidate data-product-form ${applicant ? "data-applicant" : ""} ${product ? `data-product-uuid="${escapeHtml(product.uuid)}"` : ""}><label>Product title<input name="title" value="${escapeHtml(product?.title || "")}" ${product ? "readonly" : ""} placeholder="e.g. Product strategy toolkit" required /></label><label>Description<textarea name="description" rows="5" placeholder="Explain what the customer receives and how it helps." ${product ? "readonly" : ""}>${escapeHtml(product?.description || "")}</textarea></label><div class="form-row"><label>Price<input name="price" value="${escapeHtml(product?.price || "")}" ${product ? "readonly" : ""} inputmode="decimal" placeholder="499" required /></label><label>Currency<input name="currency" value="${escapeHtml(product?.currency || APP.defaultCurrency)}" ${product ? "readonly" : ""} /></label></div><label>Category<input name="category" value="${escapeHtml(product?.category || "")}" ${product ? "readonly" : ""} placeholder="Templates, prompts, guides…" /></label><div class="upload-grid"><section class="preview-upload" data-preview-section><div class="preview-output" data-preview-output><span class="upload-icon">▧</span><strong>Product preview</strong><small>Visible in the catalogue before payment</small></div><label class="button button-secondary">Choose image<input name="preview_image" type="file" accept="image/jpeg,image/png,image/webp" data-preview-input /></label><small>Optional · JPEG, PNG or WebP · max 5 MB</small><button class="button button-ghost" type="button" data-remove-preview>Remove image</button></section><label class="file-drop"><span class="upload-icon">↑</span><strong>Upload paid product file</strong><small>Customers receive this file only after payment</small><input name="asset_file" type="file" required /></label></div><p class="form-note" data-upload-status role="status">${product ? "Resume this saved draft by choosing its files. Details are kept from the saved draft." : applicant ? "This saves a private draft with its files verified. You can publish it as soon as your application is approved." : "A private draft is saved before upload. The listing is published after file verification."}</p><p class="form-note info-note">The preview is readable while browsing. The paid file stays private and is delivered only to verified purchases.</p><p class="form-error" data-form-error></p><div class="form-actions"><a class="button button-secondary" href="${ROUTES.sellerProducts}" data-link>Cancel</a><button class="button button-primary" type="submit">${applicant ? "Upload and save draft" : "Upload and publish"} <span>→</span></button></div></form></div>`; return `${workspaceShell({ session, active: "products", content, applicant })}${footer()}`; }

export function sellerPayouts({ session, summary }) { const s = summary || {};  const content = `<div class="workspace-heading compact"><div><span class="eyebrow">Creator workspace</span><h1>Payouts</h1><p>Track earnings and payout activity.</p></div></div><section class="metric-grid payout-metrics"><article class="metric-card metric-featured"><span>Available for payout</span><strong>${escapeHtml(money(s.currency, s.available_for_payout))}</strong><small>${s.payout_hold ? "Payout hold is active" : s.payout_ready ? "Eligible for payout" : "Verification required"}</small></article><article class="metric-card"><span>Pending</span><strong>${escapeHtml(money(s.currency, s.pending_payout))}</strong><small>Processing or reserved</small></article><article class="metric-card"><span>Paid</span><strong>${escapeHtml(money(s.currency, s.paid_payout_amount))}</strong><small>Successfully paid</small></article><article class="metric-card"><span>Readiness</span><strong>${s.payout_ready ? "Ready" : "Not ready"}</strong><small>${s.payout_hold ? "Payout hold is active" : "KYC and fund account"}</small></article></section><div class="payout-banner"><div><span class="status-icon">${s.payout_ready ? "✓" : "!"}</span><div><strong>${s.payout_ready ? "Your account is payout ready" : "Complete payout verification"}</strong><p>${s.payout_ready ? "Available funds can be requested through the configured payout process." : "KYC and fund-account validation are required before payout."}</p></div></div></div><div class="table-card"><div class="table-card-title"><div><span class="eyebrow">Transactions</span><h2>Payout history</h2></div></div><div class="table-head"><span>Created</span><span>Method</span><span>Amount</span><span>Status</span></div>${(s.payouts || []).map((p) => `<div class="table-row"><span>${escapeHtml(date(p.created_on))}</span><span>${escapeHtml(p.payout_method || "Manual")}</span><strong>${escapeHtml(money(s.currency, p.amount))}</strong><span class="status status-${escapeHtml(p.status)}">${escapeHtml(statusLabel(p.status))}</span></div>`).join("") || `<p class="empty-table">No payouts recorded yet.</p>`}</div>`; return `${workspaceShell({ session, active: "payouts", content })}${footer()}`; }

export function settings({ session }) {
  const adminCard = session.user_type === APP.roles.admin ? `<div class="panel-card"><h3>Seller requests</h3><p>Review pending seller applications and approve, reject, or request more information.</p><a class="button button-primary" href="${ROUTES.adminSellerApplications}" data-link>Review requests <span>→</span></a></div>` : "";
  return `${header(session)}<main class="page workspace-page account-page"><div class="workspace-heading compact"><div><span class="eyebrow">Account settings</span><h1>${escapeHtml(session.first_name || session.username || "Account")}</h1><p>Manage your profile, purchases, and seller access.</p></div><button class="button button-danger" type="button" data-logout>Log out</button></div><section class="account-grid"><aside class="account-nav"><a class="active" href="${ROUTES.settings}" data-link>Profile</a><a href="${ROUTES.library}" data-link>Purchases</a>${statefulSeller(session) ? `<a href="${ROUTES.seller}" data-link>Seller workspace</a>` : `<a href="${ROUTES.becomeSeller}" data-link>Seller access</a>`}</aside><div class="account-content"><div class="panel-card profile-card"><div class="profile-identity">${renderAvatar(session, "profile-avatar")}<div><span class="eyebrow">Profile information</span><h2>${escapeHtml(`${session.first_name || ""} ${session.last_name || ""}`.trim() || session.username)}</h2><p>${escapeHtml(session.email || session.username || "")}</p></div></div><span class="status status-ready">Account active</span></div><div class="account-cards"><div class="panel-card"><span class="card-icon">▣</span><h3>Your library</h3><p>Open purchased products and check delivery status.</p><a class="button button-secondary" href="${ROUTES.library}" data-link>View purchases <span>→</span></a></div><div class="panel-card accent-card"><span class="card-icon">◇</span><h3>${session.user_type === APP.roles.customer ? "Become a seller" : "Creator workspace"}</h3><p>${session.user_type === APP.roles.customer ? "Apply to publish products and manage payouts." : "Manage products, earnings, and payouts."}</p><a class="button button-primary" href="${session.user_type === APP.roles.customer ? ROUTES.becomeSeller : ROUTES.seller}" data-link>${session.user_type === APP.roles.customer ? "Get seller access" : "Open workspace"} <span>→</span></a></div>${adminCard}</div></div></section></main>${footer()}`;
}

export const SELLER_STEPS = ["Store", "Identity", "Payouts"];
// Mirrors APPLICANT_DRAFT_STATUSES in the API: reviewers haven't decided yet.
export const APPLICANT_REVIEW_STATUSES = ["submitted", "under_review", "kyc_pending", "kyc_in_review", "needs_information"];

export function applicantChecklist(app = {}, products = []) {
  const hasProduct = products.length > 0;
  const hasPreview = products.some((product) => product.image_uri || product.preview_uri);
  const items = [
    [true, "Submit your application", ""],
    [hasProduct, "Create your first product", hasProduct ? "" : `<a class="text-link" href="${ROUTES.sellerProductNew}" data-link>Start a draft →</a>`],
    [hasPreview, "Add a preview image", hasProduct && !hasPreview ? `<a class="text-link" href="${ROUTES.sellerProducts}" data-link>Open products →</a>` : ""],
    [false, "Publish", "Unlocks automatically when you're approved"],
  ];
  return `<section class="review-banner" role="status"><strong>${app.status === "needs_information" ? "Your reviewer needs more information" : "Your application is in review"}</strong><p>${app.status === "needs_information" ? "Update the details below and resubmit. Your drafts are kept." : "We'll update this page when there's a decision. Meanwhile, get your first product ready so it can go live straight away."}</p></section>
    <ol class="applicant-checklist">${items.map(([done, label, extra]) => `<li class="${done ? "is-done" : ""}"><span aria-hidden="true">${done ? "✓" : "○"}</span><div><strong>${label}</strong>${extra ? `<small>${extra}</small>` : ""}</div>${done ? '<span class="visually-hidden">Done</span>' : ""}</li>`).join("")}</ol>`;
}

// Resume at the first step that still has a required field missing.
export function sellerApplicationStep(app = {}) {
  const filled = (...fields) => fields.every((field) => String(app[field] || "").trim());
  if (!filled("store_name", "category")) return 1;
  if (!filled("legal_name", "business_type", "pan_number")) return 2;
  return 3;
}

export function feeExample(percent, price = 499) {
  const rate = Number(percent);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return "";
  const fee = Math.round(price * rate) / 100;
  const money = (value) => `₹${value.toFixed(2)}`;
  return `If you sell a ₹${price} product, DigiSutra keeps ${rate}% (${money(fee)}) and you earn ${money(price - fee)}. Payment gateway charges may apply.`;
}

export function sellerApplication({ session, application, products = [] }) {
  const app = application || {};
  const locked = Boolean(app.status) && !["draft", "needs_information", "kyc_failed", "rejected"].includes(app.status);
  const supportingFields = ["product_types", "business_address", "country", "phone_number", "gstin", "kyc_document_type", "kyc_document_reference", "website_url", "portfolio_url"];
  const followUp = ["needs_information", "kyc_failed"].includes(app.status);
  const reviewNote = app.review_note || app.kyc_review_note;
  const upiEnabled = app.upi_onboarding_enabled === true;
  const upiSelected = app.payout_destination === "upi" && (upiEnabled || locked);
  const statusMessage = app.status === "withdrawn" ? "This application was withdrawn. Contact the marketplace operator for next steps."
    : app.status === "approved" ? "Your application is approved. Refresh this page to open your seller workspace."
      : "This application is under review. Refresh to check its status.";
  const input = (name, attributes = "") => `<input name="${name}" value="${escapeHtml(app[name] || "")}" ${attributes} />`;
  // Editable applications are shown as three short steps; review states show everything at once.
  const wizard = !locked && !followUp;
  const step = wizard ? sellerApplicationStep(app) : 0;
  const stepAttr = (n) => `data-seller-step="${n}" ${wizard && step !== n ? "hidden" : ""}`;
  const fee = feeExample(app.platform_fee_percent);
  const inReview = APPLICANT_REVIEW_STATUSES.includes(app.status);

  return `${header(session)}
    <main class="page workspace-page onboarding-page">
      <div class="workspace-heading compact">
        <div><h1>Become a seller</h1><p>Three short steps, about two minutes. Your progress is saved after each one.</p></div>
        ${app.status ? `<div class="status-stack"><span class="status status-${escapeHtml(app.status)}">${escapeHtml(statusLabel(app.status))}</span><span class="status status-${escapeHtml(app.kyc_status || "not_started")}">KYC ${escapeHtml(statusLabel(app.kyc_status || "not_started"))}</span></div>` : ""}
      </div>
      <div class="panel-card form-panel">
        ${reviewNote ? `<p class="info-note"><strong>Reviewer note</strong><br />${escapeHtml(reviewNote)}</p>` : ""}
        ${locked && !inReview ? `<p class="locked-note">${statusMessage}</p>` : ""}
        ${inReview ? applicantChecklist(app, products) : ""}
        <form novalidate data-seller-application-form ${wizard ? `data-step="${step}"` : ""}>
          ${wizard ? `<ol class="seller-steps" aria-label="Application progress">
            ${SELLER_STEPS.map((label, index) => `<li data-seller-step-label="${index + 1}" ${index + 1 === step ? 'aria-current="step"' : ""}><span>${index + 1}</span>${label}</li>`).join("")}
          </ol>` : ""}
          <fieldset class="seller-application-section" ${stepAttr(1)} ${locked ? "disabled" : ""}>
            <legend>Store details</legend>
            <div class="form-row">
              <label>Store name${input("store_name", 'maxlength="120" required')}</label>
              <label>Category${input("category", 'placeholder="e.g. Templates" required')}</label>
            </div>
            <label>Store description (optional)<textarea class="resize-none" name="store_description" rows="2" maxlength="5000">${escapeHtml(app.store_description || "")}</textarea></label>
          </fieldset>

          <fieldset class="seller-application-section" ${stepAttr(2)} ${locked ? "disabled" : ""}>
            <legend>Legal identity</legend>
            ${wizard ? `<p class="form-note">Indian law needs this to pay you. It stays private and is only seen by reviewers.</p>` : ""}
            <div class="form-row">
              <label>Legal name${input("legal_name", "required")}</label>
              <label>Business type<select name="business_type" required>
                ${["", "individual", "proprietorship", "partnership", "llp", "private_limited", "public_limited", "trust", "ngo", "society"].map((item) => `<option value="${item}" ${item === (app.business_type || "") ? "selected" : ""}>${escapeHtml(item ? statusLabel(item) : "Select business type")}</option>`).join("")}
              </select></label>
            </div>
            <label>PAN${input("pan_number", 'maxlength="10" autocapitalize="characters" spellcheck="false" required')}</label>
          </fieldset>

          <div ${stepAttr(3)}>
          <fieldset class="seller-application-section" ${locked ? "disabled" : ""}>
            <legend>Payout destination</legend>
            ${upiEnabled ? `<div class="payout-options" role="group" aria-label="Payout method">
              <label class="check-row"><input type="radio" name="payout_destination" value="bank_account" data-payout-destination ${upiSelected ? "" : "checked"} /> Bank account</label>
              <label class="check-row"><input type="radio" name="payout_destination" value="upi" data-payout-destination ${upiSelected ? "checked" : ""} /> UPI ID</label>
            </div>` : `<input type="hidden" name="payout_destination" value="${upiSelected ? "upi" : "bank_account"}" />`}
            ${!upiEnabled && app.payout_destination === "upi" && !locked ? `<p class="form-note">UPI payouts are currently unavailable. Enter a bank account to continue.</p>` : ""}
            ${!upiSelected || upiEnabled ? `<div class="payout-fields" data-payout-fields="bank_account" ${upiSelected ? "hidden" : ""}>
              <label>Bank account holder name${input("bank_account_holder_name", `required ${upiSelected ? "disabled" : ""}`)}</label>
              <div class="form-row">
                <label>Last 4 digits of account number${input("bank_account_last4", `maxlength="4" inputmode="numeric" pattern="[0-9]{4}" required ${upiSelected ? "disabled" : ""}`)}</label>
                <label>IFSC code${input("bank_ifsc", `maxlength="11" autocapitalize="characters" spellcheck="false" required ${upiSelected ? "disabled" : ""}`)}</label>
              </div>
            </div>` : ""}
            ${upiEnabled || upiSelected ? `<div class="payout-fields" data-payout-fields="upi" ${upiSelected ? "" : "hidden"}>
              <label>UPI ID${input("upi_id", `maxlength="255" placeholder="name@bank" autocapitalize="none" spellcheck="false" required ${upiSelected ? "" : "disabled"}`)}</label>
              <p class="form-note">Use a UPI ID registered to the person or business listed above. A reviewer checks the account holder before approval.</p>
            </div>` : ""}
          </fieldset>
          ${fee ? `<p class="info-note fee-example" data-fee-example>${fee}</p>` : ""}

          ${followUp || supportingFields.some((field) => app[field]) ? `<details class="seller-supporting-details" ${followUp ? "open" : ""}>
            <summary>Supporting details</summary>
            <fieldset class="seller-application-section" ${locked ? "disabled" : ""}>
              <legend class="visually-hidden">Supporting details</legend>
              <p class="form-note">Provide these details if requested by your reviewer. Use the document reference from your verification process.</p>
              <label>Business address<textarea class="resize-none" name="business_address" rows="2" maxlength="500">${escapeHtml(app.business_address || "")}</textarea></label>
              <div class="form-row">
                <label>Country${input("country")}</label>
                <label>Phone number${input("phone_number", 'type="tel"')}</label>
              </div>
              <div class="form-row">
                <label>GSTIN${input("gstin", 'maxlength="15"')}</label>
                <label>Product types${input("product_types", 'maxlength="1000"')}</label>
              </div>
              <div class="form-row">
                <label>Document type${input("kyc_document_type")}</label>
                <label>Document reference${input("kyc_document_reference", 'maxlength="500"')}</label>
              </div>
              <div class="form-row">
                <label>Website${input("website_url", 'maxlength="2048"')}</label>
                <label>Portfolio URL${input("portfolio_url", 'maxlength="2048"')}</label>
              </div>
            </fieldset>
          </details>` : ""}

          <label class="check-row"><input type="checkbox" name="terms_accepted" required ${app.terms_accepted ? "checked" : ""} ${locked ? "disabled" : ""} /> I accept the seller terms</label>
          </div>
          <p class="form-error" data-form-error></p>
          ${locked ? "" : `<div class="form-actions">
            ${wizard ? `<button class="button button-secondary" type="button" data-seller-step-back ${step === 1 ? "hidden" : ""}>Back</button>` : ""}
            <button class="button button-secondary" type="submit" formnovalidate data-seller-application-action="draft">Save draft</button>
            ${wizard ? `<button class="button button-primary" type="button" data-seller-step-next ${step === 3 ? "hidden" : ""}>Continue</button>` : ""}
            <button class="button button-primary" type="submit" data-seller-application-action="submit" ${wizard && step !== 3 ? "hidden" : ""}>Submit for review</button>
          </div>`}
        </form>
        ${app.uuid && (locked || followUp) ? `<div class="form-actions seller-status-actions">
          <button class="button button-secondary" type="button" data-refresh-page>Refresh status</button>
          ${["submitted", "under_review", "kyc_pending", "kyc_in_review", "needs_information"].includes(app.status) ? `<button class="button button-danger" type="button" data-withdraw-application="${escapeHtml(app.uuid)}">Withdraw application</button>` : ""}
        </div>` : ""}
      </div>
    </main>${footer()}`;
}

export function adminSellerApplications({ session, applications }) {
  const rows = applications.map((item) => {
    const canStartKyc = ["submitted", "under_review", "kyc_pending"].includes(item.status);
    const canVerifyKyc = ["kyc_pending", "kyc_in_review", "kyc_failed"].includes(item.status);
    const canApprove = item.status === "kyc_verified";
    const canReject = ["submitted", "under_review", "kyc_pending", "kyc_in_review", "kyc_failed", "needs_information"].includes(item.status);
    return `<article class="admin-request-row"><div><span class="eyebrow">${escapeHtml(item.category || "Seller request")}</span><h3>${escapeHtml(item.store_name || "Unnamed store")}</h3><p>${escapeHtml(item.store_description || "No description provided.")}</p><small>${escapeHtml(item.applicant?.email || item.applicant?.username || "Unknown applicant")} · ${escapeHtml(date(item.submitted_on || item.created_on))}</small><small>KYC ${escapeHtml(statusLabel(item.kyc_status || "not_started"))} · Fund ${escapeHtml(statusLabel(item.fund_account_status || "not_started"))} · ${escapeHtml(item.provider || "manual")}</small></div><div class="status-stack"><span class="status status-${escapeHtml(item.status)}">${escapeHtml(statusLabel(item.status))}</span><span class="status status-${escapeHtml(item.kyc_status || "not_started")}">KYC ${escapeHtml(statusLabel(item.kyc_status || "not started"))}</span></div><div class="form-actions"><button class="button button-secondary" type="button" data-admin-seller-action="view" data-application-uuid="${escapeHtml(item.uuid)}">View application</button>${canStartKyc ? `<button class="button button-secondary" type="button" data-admin-seller-action="start-kyc-review" data-application-uuid="${escapeHtml(item.uuid)}">Start KYC</button>` : ""}${canVerifyKyc ? `<button class="button button-primary" type="button" data-admin-seller-action="verify-kyc" data-application-uuid="${escapeHtml(item.uuid)}">Verify KYC</button><button class="button button-secondary" type="button" data-admin-seller-action="fail-kyc" data-application-uuid="${escapeHtml(item.uuid)}">Fail KYC</button>` : ""}${canApprove ? `<button class="button button-primary" type="button" data-admin-seller-action="approve" data-application-uuid="${escapeHtml(item.uuid)}">Approve seller</button>` : ""}${canReject ? `<button class="button button-secondary" type="button" data-admin-seller-action="request-information" data-application-uuid="${escapeHtml(item.uuid)}" ${item.status === "needs_information" ? "disabled" : ""}>Request info</button><button class="button button-secondary" type="button" data-admin-seller-action="reject" data-application-uuid="${escapeHtml(item.uuid)}">Reject</button>` : ""}</div></article>`;
  }).join("");
  const content = `<div class="workspace-heading compact"><div><span class="eyebrow">Trust operations</span><h1>Seller applications</h1><p>Review verification status and seller readiness.</p></div><button class="button button-secondary" type="button" data-refresh-admin-sellers>Refresh</button></div><div class="table-toolbar table-toolbar-summary"><strong>Application queue</strong><span>${applications.length} applications</span></div><section class="admin-request-list">${rows || `<div class="panel-card"><h3>No seller requests</h3><p>Submitted seller applications will appear here.</p></div>`}</section>`;
  return `${workspaceShell({ session, active: "applications", content, admin: true })}${footer()}`;
}

export function checkout({ session, product, checkout }) {
  if (!product) return `${header(session)}<main class="page">${notFound("Product not found", "This product may have been unpublished or moved.")}</main>${footer()}`;
  const order = checkout?.order;
  return `${header(session)}<main class="page checkout-page"><a class="back-link" href="/products/${encodeURIComponent(product.uuid)}" data-link>← Back to product</a><section class="checkout-grid"><div class="panel-card"><span class="eyebrow">Checkout</span><h1>${escapeHtml(product.title)}</h1><p>${escapeHtml(product.description || "Digital access after payment confirmation.")}</p><div class="checkout-total"><span>Total</span><strong>${escapeHtml(money(product.currency, product.price))}</strong></div></div><div class="panel-card payment-panel"><span class="eyebrow">Payment</span>${order ? `<h2>Payment order ready</h2><p>Order ${escapeHtml(order.provider_order_id || order.uuid)} is ready for Razorpay checkout.</p><button class="button button-primary button-wide" data-open-razorpay>Pay with Razorpay <span>→</span></button><p class="form-note">Complete payment in the secure Razorpay popup. Access is added to your library after confirmation.</p>` : `<h2>Review and continue</h2><p>We will create your order and send you to Razorpay checkout.</p><button class="button button-primary button-wide" data-start-checkout="${escapeHtml(product.uuid)}">Continue to payment <span>→</span></button>`}<p class="form-error" data-checkout-error role="alert"></p><p data-payment-status role="status"></p>${order ? `<button class="button button-secondary" type="button" data-check-payment>Check payment status</button>` : ""}</div></section></main>${footer()}`;
}

function footer(marketing = false) {
  if (marketing) return `<footer class="site-footer marketing-footer"><a href="${ROUTES.home}" data-link>${APP.name}<span aria-hidden="true">✱</span></a></footer>`;
  return `<footer class="site-footer"><span>© ${new Date().getFullYear()} ${APP.name}</span><span>Thoughtful digital work, kept simple.</span></footer>`;
}
function notFound(title, body) { return `<div class="not-found"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p><a class="button button-primary" href="${ROUTES.catalog}" data-link>Return to marketplace</a></div>`; }

export function pageState({ session, title, message, loading = false, retry = false, action = null }) {
  return `${header(session)}<main class="page" ${loading ? 'aria-busy="true"' : ''}><section class="panel-card route-state"><h1 tabindex="-1">${escapeHtml(title)}</h1><p role="${loading ? "status" : "alert"}">${escapeHtml(message)}</p>${retry ? '<button class="button button-secondary" type="button" data-refresh-page>Try again</button>' : ''}${action ? `<a class="button button-primary" href="${escapeHtml(action.href)}" data-link>${escapeHtml(action.label)}</a>` : ""}<a class="button button-secondary" href="${ROUTES.home}" data-link>Go home</a></section></main>${footer()}`;
}

export function applicationDetails(application) {
  const upi = application.payout_destination === "upi";
  const fields = ["store_name", "category", "product_types", "website_url", "portfolio_url", "legal_name", "business_type", "business_address", "country", "phone_number", "pan_number", "gstin",
    ...(upi ? ["upi_id"] : ["bank_account_holder_name", "bank_account_last4", "bank_ifsc"]),
    "kyc_document_type", "kyc_document_reference", "provider_account_status", "fund_account_status", "kyc_status", "status"];
  return `<dl class="application-details"><div><dt>Payout destination</dt><dd>${upi ? "UPI ID" : "Bank account"}</dd></div>${fields.map((key) => `<div><dt>${key === "upi_id" ? "UPI ID" : escapeHtml(statusLabel(key))}</dt><dd>${escapeHtml(application[key] || "Not provided")}</dd></div>`).join("")}</dl>`;
}

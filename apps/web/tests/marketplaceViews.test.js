import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

import {
  adminSellerApplications,
  auth,
  catalog,
  catalogLoading,
  checkout,
  detail,
  home,
  library,
  publicPage,
  seller,
  sellerApplication,
  sellerPayouts,
  sellerProductNew,
  sellerProducts,
  settings,
} from "../src/views/marketplace.js";

const customer = { username: "maya", first_name: "Maya", last_name: "Rao", email: "maya@example.com", user_type: "customer" };
const creator = { ...customer, user_type: "seller" };
const admin = { ...customer, user_type: "admin" };
const product = {
  uuid: "product::1",
  title: "Product Strategy Toolkit",
  description: "A practical toolkit for clearer product decisions.",
  category: "Templates",
  currency: "INR",
  price: "499.00",
  owner_username: "creator",
  is_active: true,
  is_public: true,
};

test("customer pages render their primary interaction hooks", () => {
  const homepage = home({ session: customer, products: [product] });
  assert.match(homepage, /Discover digital products from independent creators/);
  assert.match(homepage, /data-home-search/);
  assert.match(homepage, /class="mobile-nav"/);
  assert.doesNotMatch(homepage, />Categories<\/a>/);
  assert.match(homepage, /data-category="Templates"/);
  const catalogue = catalog({ session: customer, products: [product] });
  assert.match(catalogue, /data-catalog-form/);
  assert.match(catalogue, /product-card-media/);
  assert.match(detail({ session: customer, product }), /data-buy-product="product::1"/);
  assert.match(auth({ mode: "signup" }), /data-auth-form data-mode="signup"/);
  assert.match(settings({ session: customer }), /data-logout/);
  assert.match(checkout({ session: customer, product }), /data-start-checkout="product::1"/);
  assert.match(checkout({ session: customer, product, checkout: { order: { uuid: "order::1" } } }), /data-open-razorpay/);
});

test("catalogue retains all category choices while showing filtered products", () => {
  const other = { ...product, uuid: "product::2", title: "Writing guide", category: "Guides" };
  const html = catalog({ session: customer, products: [product], availableProducts: [product, other], category: "Templates" });
  assert.match(html, /<option value="Guides"/);
  assert.match(html, /<option value="Templates" selected>/);
  assert.doesNotMatch(html, /Writing guide/);
});

test("catalogue provides clear, reset, retry and stable loading states", () => {
  const filtered = catalog({ session: customer, products: [], query: "unknown", category: "Templates" });
  assert.match(filtered, /data-clear-search aria-label="Clear search"/);
  assert.match(filtered, /data-reset-catalog/);
  assert.match(filtered, /No matches yet/);
  const failed = catalog({ session: customer, products: [], error: "upstream failed" });
  assert.match(failed, /data-retry-products/);
  assert.doesNotMatch(failed, /upstream failed/);
  assert.match(catalogLoading({ session: customer }), /aria-busy="true"/);
  assert.match(home({ session: customer, products: [], loading: true }), /Loading products/);
});

test("library only enables verified paid downloads", () => {
  const ready = library({
    session: customer,
    purchases: [{
      order: { uuid: "order::1", product_title: product.title, payment_status: "paid", delivery_status: "ready" },
      assets: [{ uuid: "asset::1", asset_status: "verified" }],
      access_records: [{ access_status: "granted" }],
    }],
  });
  const pending = library({ session: customer, purchases: [{ order: { product_title: product.title, payment_status: "pending" } }] });

  assert.match(ready, /data-library-order="order::1" data-library-asset="asset::1"/);
  assert.doesNotMatch(pending, /data-library-order=/);
  assert.match(pending, /disabled>Not ready/);
});

test("seller workspace pages preserve operational forms and navigation", () => {
  const summary = { currency: "INR", gross_sales_amount: "1000", net_seller_amount: "900", available_for_payout: "500", pending_payout: "100", products_count: 1, payout_ready: true, payouts: [] };

  assert.match(seller({ session: creator, summary, products: [product] }), /class="active" aria-current="page" href="\/seller"/);
  assert.match(sellerProducts({ session: creator, products: [product] }), /Product Strategy Toolkit/);
  assert.match(sellerProductNew({ session: creator }), /data-product-form/);
  assert.match(sellerProductNew({ session: creator }), /name="asset_file"/);
  assert.match(sellerProductNew({ session: creator }), /name="preview_image"/);
  assert.match(sellerProductNew({ session: creator }), /Visible in the catalogue before payment/);
  assert.match(sellerPayouts({ session: creator, summary }), /Payout history/);
});

test("seller onboarding and admin review preserve workflow hooks", () => {
  const application = { uuid: "application::1", status: "submitted", kyc_status: "not_started", store_name: "Maya Studio", applicant: { email: customer.email } };
  const form = sellerApplication({ session: customer, application: { status: "draft" } });
  const review = adminSellerApplications({ session: admin, applications: [application] });

  assert.match(form, /data-seller-application-form/);
  assert.match(form, /data-seller-application-action="submit"/);
  assert.match(review, /data-refresh-admin-sellers/);
  assert.match(review, /data-admin-seller-action="start-kyc-review"/);
});


test("seller draft bypasses submit-only required field validation", () => {
  const html = sellerApplication({ session: customer, application: {} });
  assert.match(html, /type="submit" formnovalidate data-seller-application-action="draft"/);
  assert.match(html, /type="submit" data-seller-application-action="submit"/);
});

test("seller onboarding asks for supporting details only on follow-up or saved applications", () => {
  const initial = new JSDOM(sellerApplication({ session: customer })).window.document;
  const form = initial.querySelector("[data-seller-application-form]");
  assert.deepEqual([...form.querySelectorAll("[required]")].map((field) => field.name), [
    "store_name", "category", "legal_name", "business_type", "pan_number",
    "bank_account_holder_name", "bank_account_last4", "bank_ifsc", "terms_accepted",
  ]);
  assert.equal(form.elements.store_description.required, false);
  assert.equal(form.elements.business_address, undefined);
  assert.equal(form.elements.kyc_document_reference, undefined);

  const followUp = new JSDOM(sellerApplication({
    session: customer, application: { status: "needs_information", review_note: "Please add the verification reference." },
  })).window.document;
  assert.ok(followUp.querySelector(".seller-supporting-details").open);
  assert.equal(followUp.querySelector("[name=kyc_document_reference]").required, false);
  assert.match(followUp.querySelector(".info-note").textContent, /Please add the verification reference/);

  const saved = new JSDOM(sellerApplication({
    session: customer, application: { status: "draft", business_address: "Saved address" },
  })).window.document;
  assert.equal(saved.querySelector("[name=business_address]").value, "Saved address");
});

test("seller applications show only the available payout choices and preserve a saved UPI ID", () => {
  const bankOnly = new JSDOM(sellerApplication({ session: customer, application: {} })).window.document;
  assert.equal(bankOnly.querySelector("[data-payout-destination]"), null);
  assert.equal(bankOnly.querySelector("[name=upi_id]"), null);

  const upiApp = new JSDOM(sellerApplication({
    session: customer,
    application: { status: "draft", upi_onboarding_enabled: true, payout_destination: "upi", upi_id: "demo@bank" },
  })).window.document;
  assert.equal(upiApp.querySelector("[data-payout-destination]:checked").value, "upi");
  assert.equal(upiApp.querySelector("[name=upi_id]").value, "demo@bank");
  assert.equal(upiApp.querySelector("[name=bank_ifsc]").disabled, true);
  assert.equal(upiApp.querySelector('[data-payout-fields="bank_account"]').hidden, true);
});

test("authentication mode cannot inject markup", () => {
  const html = auth({ mode: 'login"><img src=x onerror=alert(1)>' });
  assert.match(html, /data-auth-form data-mode="login"/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /onerror/);
});


test("home links real listing previews and escapes listing content", () => {
  const item = { ...product, uuid: "product/one", title: "<script>bad</script>", image_uri: "/preview.png" };
  const document = new JSDOM(home({ session: null, products: [item] })).window.document;
  const card = document.querySelector(".product-card-link");
  assert.equal(card.getAttribute("href"), "/products/product%2Fone");
  assert.equal(card.querySelector("img").getAttribute("src"), item.image_uri);
  assert.equal(card.querySelector("h3").textContent, item.title);
  assert.match(card.querySelector(".product-card-footer strong").textContent, /^₹/);
  assert.equal(document.querySelector("script"), null);
});

test("empty, loading, and failed home pages do not invent listings", () => {
  for (const options of [{}, { loading: true }, { error: "Offline" }]) {
    const document = new JSDOM(home({ session: null, products: [], ...options })).window.document;
    assert.equal(document.querySelector(".product-card-link"), null);
    assert.ok(document.querySelector(".public-hero"));
    if (options.error) assert.ok(document.querySelector("[data-retry-products]"));
  }
});

test("public pages provide real destinations, filtered articles and a pricing FAQ", () => {
  const blog = new JSDOM(publicPage({ session: null, path: "/blog", filter: "selling" })).window.document;
  assert.equal(blog.querySelectorAll(".blog-featured a, .blog-more li a").length, 2);
  assert.equal(blog.querySelector(".site-nav [href='/features']").textContent, "Features");
  assert.equal(blog.querySelector(".header-sell").getAttribute("href"), "/become-seller");

  const slug = blog.querySelector(".blog-featured a").getAttribute("href").split("/").pop();
  const article = new JSDOM(publicPage({ session: null, path: "article", slug })).window.document;
  assert.equal(article.querySelector("h1").textContent, "Create your first digital product");
  assert.equal(article.querySelectorAll(".blog-article section").length, 3);
  assert.match(publicPage({ session: null, path: "article", slug: "missing" }), /Article not found/);

  const pricing = new JSDOM(publicPage({ session: null, path: "/pricing" })).window.document;
  assert.equal(pricing.querySelectorAll(".pricing-faq details").length, 3);
  assert.match(pricing.querySelector(".pricing-panels").textContent, /10%[\s\S]*Illustrative rate[\s\S]*₹90/);
  assert.match(pricing.querySelector(".pricing-faq").textContent, /final fee rate is yet to be announced/);

  const features = new JSDOM(publicPage({ session: creator, path: "/features" })).window.document;
  assert.equal(features.querySelectorAll(".workflow-loop li").length, 4);
  assert.equal(features.querySelector("main a.button").getAttribute("href"), "/seller");

  const about = new JSDOM(publicPage({ session: null, path: "/about" })).window.document;
  assert.equal(about.querySelector(".marketing-text-link").getAttribute("href"), "/features");
});

test("product details keep the full description and one purchase action", () => {
  const item = { ...product, description: "First line\nSecond line <script>bad()</script>" };
  const document = new JSDOM(detail({ session: customer, product: item })).window.document;
  assert.equal(document.querySelector(".product-description p").textContent, item.description);
  assert.equal(document.querySelectorAll("[data-buy-product]").length, 1);
  assert.equal(document.querySelector(".purchase-panel [data-buy-product]").getAttribute("data-buy-product"), item.uuid);
  assert.equal(document.querySelector(".product-breadcrumb [aria-current='page']").textContent, item.title);
  assert.match(document.querySelector(".preview-caption").textContent, /no creator preview/);
  assert.equal(document.querySelector("script"), null);
});

test("editable seller applications are split into three resumable steps", async () => {
  const { sellerApplicationStep } = await import("../src/views/marketplace.js");
  assert.equal(sellerApplicationStep({}), 1);
  assert.equal(sellerApplicationStep({ store_name: "Maya Studio", category: "Templates" }), 2);
  assert.equal(sellerApplicationStep({ store_name: "Maya Studio", category: "Templates", legal_name: "Maya S", business_type: "individual", pan_number: "ABCPS1234K" }), 3);

  const fresh = new JSDOM(sellerApplication({ session: customer, application: {} })).window.document;
  const visible = [...fresh.querySelectorAll("[data-seller-step]")].filter((section) => !section.hidden).map((section) => section.dataset.sellerStep);
  assert.deepEqual(visible, ["1"]);
  assert.equal(fresh.querySelector('[aria-current="step"]').textContent.trim(), "1Store");
  assert.equal(fresh.querySelector("[data-seller-step-back]").hidden, true);
  assert.equal(fresh.querySelector('[data-seller-application-action="submit"]').hidden, true);

  const resumed = new JSDOM(sellerApplication({ session: customer, application: { status: "draft", store_name: "Maya Studio", category: "Templates" } })).window.document;
  assert.equal(resumed.querySelector("[data-seller-application-form]").dataset.step, "2");

  const review = new JSDOM(sellerApplication({ session: customer, application: { status: "needs_information", store_name: "Maya Studio" } })).window.document;
  assert.equal(review.querySelector(".seller-steps"), null);
  assert.equal([...review.querySelectorAll("[data-seller-step]")].some((section) => section.hidden), false);
});

test("the payout step shows the platform fee as a worked example", async () => {
  const { feeExample } = await import("../src/views/marketplace.js");
  assert.equal(feeExample("10"), "If you sell a ₹499 product, DigiSutra keeps 10% (₹49.90) and you earn ₹449.10. Payment gateway charges may apply.");
  assert.equal(feeExample(undefined), "");
  assert.equal(feeExample("150"), "");
  const doc = new JSDOM(sellerApplication({ session: customer, application: { platform_fee_percent: "10" } })).window.document;
  assert.match(doc.querySelector("[data-fee-example]").textContent, /you earn ₹449.10/);
});

test("applicant product form saves a draft instead of publishing", async () => {
  const { sellerProductNew } = await import("../src/views/marketplace.js");
  const doc = new JSDOM(sellerProductNew({ session: customer, applicant: true })).window.document;
  assert.ok(doc.querySelector("[data-product-form]").hasAttribute("data-applicant"));
  assert.match(doc.querySelector('[data-product-form] button[type="submit"]').textContent, /Upload and save draft/);
  const seller = new JSDOM(sellerProductNew({ session: { ...customer, user_type: "seller" } })).window.document;
  assert.equal(seller.querySelector("[data-product-form]").hasAttribute("data-applicant"), false);
});

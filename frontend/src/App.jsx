import { useCallback, useEffect, useRef, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
  useSearchParams,
} from "react-router-dom";

import {
  fetchDiscountsApi,
  bulkDeactivateApi,
  bulkActivateApi,
  fetchActivityLogsApi,
  fetchDiscountAnalyticsApi,
  fetchDiscountOrdersApi,
  clearActivityLogsApi,
  checkAdminSessionApi,
  loginAdminApi,
  logoutAdminApi,
  createDiscountApi,
} from "./services/discountApi";
import { AUTH_EXPIRED_EVENT } from "./services/shopifyFetch";
import {
  createInfluencerCampaignCouponsApi,
  fetchInfluencerCampaignApi,
} from "./services/influencerCouponApi";

// Layout and Dashboard Components
import DiscountManagement from "./components/DiscountManagement";
import AdminLayout from "./components/layout/AdminLayout";
import DashboardOverview from "./components/DashboardOverview";
import OrdersOverview from "./components/OrdersOverview";

// Discount Components
import CreateDiscountSelector from "./components/discount/create";
import BasicDiscountForm from "./components/discount/forms/BasicDiscountForm";
import BxgyDiscountForm from "./components/discount/forms/BxgyDiscountForm";
import FreeShippingForm from "./components/discount/forms/FreeShippingForm";
import AppDiscountForm from "./components/discount/forms/AppDiscountForm";

import CreateDiscountPage from "./components/discount/CreateDiscountPage";

// Influencer Components
import InfluencerList from "./components/influencer/InfluencerList";
import InfluencerCouponManagement from "./components/influencer/InfluencerCouponManagement";
import InfluencerReport from "./components/InfluencerReport/InfluencerReport";

// Campaign Components
import CampaignManagement from "./components/campaign/CampaignCreate";
import CampaignList from "./components/campaign/CampaignList";

// Campaign platform (blueprint): campaigns -> influencers -> codes -> performance
import CampaignDashboard from "./components/platform/pages/CampaignDashboard";
import CampaignsPage from "./components/platform/pages/CampaignsPage";
import CampaignWizard from "./components/platform/pages/CampaignWizard";
import CampaignDetail from "./components/platform/pages/CampaignDetail";
import CampaignEdit from "./components/platform/pages/CampaignEdit";
import ReportsPage from "./components/platform/pages/ReportsPage";
import AuditLogPage from "./components/platform/pages/AuditLogPage";
import SettingsPage from "./components/platform/pages/SettingsPage";
import InfluencerProfile from "./components/platform/pages/InfluencerProfile";
import { CodesPage, JobPage, TemplatesPage } from "./components/platform/pages/SmallPages";

const PLATFORM_TITLES = [
  ["/campaigns/new", "Create Campaign"],
  ["/campaigns/templates", "Campaign Templates"],
  ["/campaigns/classic", "Campaigns (classic list)"],
  ["/campaigns/", "Campaign"],
  ["/codes", "Discount Codes"],
  ["/jobs/", "Bulk Operation"],
  ["/reports", "Reports & Analytics"],
  ["/activity-logs", "Activity Logs"],
  ["/settings", "Settings"],
  ["/influencer/", "Influencer Profile"],
];

// ========================================
// ROOT REDIRECT
// ========================================

function RootRedirect() {
  const { hash, search } = useLocation();

  const hashDestination = hash.startsWith("#/")
    ? hash.slice(1)
    : "";

  const destination =
    hashDestination && hashDestination !== "/"
      ? hashDestination
      : `/dashboard${search}`;

  return <Navigate to={destination} replace />;
}

// ========================================
// MAIN DASHBOARD
// ========================================

function Dashboard({ username, onLogout, onSessionExpired }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Page Matching
  const isDashboardPage = useMatch("/dashboard");
  const isOrdersPage = useMatch("/orders");
  const isCreateDiscountPage = useMatch("/discounts-create");

  const isInfluencerPage = useMatch("/influencer");
  const isInfluencerCouponsPage = useMatch("/influencer-coupons");
  const isInfluencerReportPage = useMatch("/influencer-report");
  const isCampaignPage = useMatch("/campaign");
  const isCampaignListPage = useMatch("/campaigns");

  const currentPage = isDashboardPage
    ? "dashboard"
    : isOrdersPage
      ? "orders"
      : isCreateDiscountPage
        ? "discounts-create"
        : isInfluencerPage
          ? "influencer"
          : isInfluencerCouponsPage
            ? "influencer-coupons"
            : isInfluencerReportPage
              ? "influencer-report"
              : isCampaignPage
                ? "campaign"
                : isCampaignListPage
                  ? "campaigns"
                  : "discounts";

  const selectedOrderDiscount =
    searchParams.get("discountCode") || "";

  // ========================================
  // DISCOUNT FORM STATES
  // ========================================

  const [selectedDiscountType, setSelectedDiscountType] = useState(
    searchParams.get("discountType") || ""
  );

  const [showDiscountSelector, setShowDiscountSelector] = useState(
    !searchParams.get("discountType")
  );
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [editingCampaignId, setEditingCampaignId] = useState("");

  // ========================================
  // DISCOUNT STATES
  // ========================================

  const [discounts, setDiscounts] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [discountFilter, setDiscountFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [logs, setLogs] = useState([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [isSuccessMessageExiting, setIsSuccessMessageExiting] =
    useState(false);

  // ========================================
  // THEME STATES
  // ========================================

  const [isDarkTheme, setIsDarkTheme] = useState(false);

  // ========================================
  // ANALYTICS STATES
  // ========================================

  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState("");

  // ========================================
  // ORDERS STATES
  // ========================================

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");

  const [ordersPageInfo, setOrdersPageInfo] = useState({
    hasNextPage: false,
    endCursor: null,
  });

  const [ordersCursorHistory, setOrdersCursorHistory] =
    useState([null]);

  // ========================================
  // REFS
  // ========================================

  const successTimer = useRef(null);
  const successExitTimer = useRef(null);
  const ordersRequestId = useRef(0);

  // ========================================
  // THEME
  // ========================================

  useEffect(() => {
    document.documentElement.dataset.theme = isDarkTheme
      ? "dark"
      : "light";
  }, [isDarkTheme]);

  // ========================================
  // CLEAR TIMERS
  // ========================================

  useEffect(
    () => () => {
      window.clearTimeout(successTimer.current);
      window.clearTimeout(successExitTimer.current);
    },
    []
  );

  // ========================================
  // REQUEST ERROR HANDLER
  // ========================================

  const handleRequestError = useCallback(
    (err) => {
      if (err.status === 401) {
        onSessionExpired();
      } else {
        setError(err.message || "Something went wrong.");
      }
    },
    [onSessionExpired]
  );

  // ========================================
  // LOAD DISCOUNTS AND ACTIVITY LOGS
  // ========================================

  async function loadAll() {
    setError("");
    setLoading(true);

    try {
      const [discountList, logList] = await Promise.all([
        fetchDiscountsApi(),
        fetchActivityLogsApi(),
      ]);

      setDiscounts(discountList);
      setLogs(logList);

      setSelectedIds((prev) => [
        ...discountList
          .filter(
            (discount) =>
              String(discount.status).toUpperCase() === "ACTIVE"
          )
          .map((discount) => discount.id),

        ...prev.filter((id) =>
          discountList.some(
            (discount) =>
              discount.id === id &&
              String(discount.status).toUpperCase() === "EXPIRED"
          )
        ),
      ]);

      return "";
    } catch (err) {
      handleRequestError(err);
      return err.message || "Unable to refresh data.";
    } finally {
      setLoading(false);
    }
  }

  // ========================================
  // SUCCESS MESSAGE
  // ========================================

  function showSuccessMessage(message) {
    window.clearTimeout(successTimer.current);
    window.clearTimeout(successExitTimer.current);

    setSuccessMessage(message);
    setIsSuccessMessageExiting(false);

    successTimer.current = window.setTimeout(() => {
      setIsSuccessMessageExiting(true);

      successExitTimer.current = window.setTimeout(() => {
        setSuccessMessage("");
        setIsSuccessMessageExiting(false);

        successTimer.current = null;
        successExitTimer.current = null;
      }, 350);
    }, 30000);
  }

  // ========================================
  // INITIAL DATA LOADING
  // ========================================

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [discountList, logList] = await Promise.all([
          fetchDiscountsApi(),
          fetchActivityLogsApi(),
        ]);

        if (cancelled) return;

        setDiscounts(discountList);
        setLogs(logList);

        setSelectedIds((prev) => [
          ...discountList
            .filter(
              (discount) =>
                String(discount.status).toUpperCase() === "ACTIVE"
            )
            .map((discount) => discount.id),

          ...prev.filter((id) =>
            discountList.some(
              (discount) =>
                discount.id === id &&
                String(discount.status).toUpperCase() === "EXPIRED"
            )
          ),
        ]);
      } catch (err) {
        if (!cancelled) {
          handleRequestError(err);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadInitialData();

    return () => {
      cancelled = true;
    };
  }, [handleRequestError]);

  // ========================================
  // DASHBOARD ANALYTICS
  // ========================================

  useEffect(() => {
    if (currentPage !== "dashboard") return undefined;

    let cancelled = false;

    async function loadAnalytics() {
      setAnalyticsLoading(true);
      setAnalyticsError("");

      try {
        const data = await fetchDiscountAnalyticsApi();

        if (!cancelled) {
          setAnalyticsData(data);
        }
      } catch (err) {
        if (!cancelled) {
          if (err.status === 401) {
            onSessionExpired();
          } else {
            setAnalyticsError(err.message);
          }
        }
      } finally {
        if (!cancelled) {
          setAnalyticsLoading(false);
        }
      }
    }

    loadAnalytics();

    return () => {
      cancelled = true;
    };
  }, [currentPage, onSessionExpired]);

  // ========================================
  // ORDERS
  // ========================================

  useEffect(() => {
    if (currentPage !== "orders") return undefined;

    let cancelled = false;

    const requestId = ++ordersRequestId.current;

    async function loadOrders() {
      setOrders([]);

      setOrdersPageInfo({
        hasNextPage: false,
        endCursor: null,
      });

      setOrdersCursorHistory([null]);

      setOrdersLoading(true);
      setOrdersError("");

      try {
        const data = await fetchDiscountOrdersApi({
          discountCode: selectedOrderDiscount,
        });

        if (!cancelled) {
          setOrders(data.orders || []);

          setOrdersPageInfo(
            data.pageInfo || {
              hasNextPage: false,
              endCursor: null,
            }
          );
        }
      } catch (err) {
        if (!cancelled) {
          if (err.status === 401) {
            onSessionExpired();
          } else {
            setOrdersError(err.message);
          }
        }
      } finally {
        if (!cancelled) {
          setOrdersLoading(false);
        }
      }
    }

    loadOrders();

    return () => {
      cancelled = true;

      if (ordersRequestId.current === requestId) {
        ordersRequestId.current += 1;
      }
    };
  }, [currentPage, selectedOrderDiscount, onSessionExpired]);

  // ========================================
  // ORDERS PAGINATION
  // ========================================

  async function changeOrdersPage(direction) {
    if (ordersLoading) return;

    const currentPageIndex = ordersCursorHistory.length - 1;

    if (direction === "previous" && currentPageIndex === 0) {
      return;
    }

    if (
      direction === "next" &&
      !ordersPageInfo.hasNextPage
    ) {
      return;
    }

    const after =
      direction === "next"
        ? ordersPageInfo.endCursor
        : ordersCursorHistory[currentPageIndex - 1];

    if (direction === "next" && !after) return;

    const requestId = ordersRequestId.current;

    setOrdersLoading(true);
    setOrdersError("");

    try {
      const data = await fetchDiscountOrdersApi({
        after,
        discountCode: selectedOrderDiscount,
      });

      if (requestId !== ordersRequestId.current) return;

      setOrders(data.orders || []);

      setOrdersPageInfo(
        data.pageInfo || {
          hasNextPage: false,
          endCursor: null,
        }
      );

      setOrdersCursorHistory((history) =>
        direction === "next"
          ? [...history, after]
          : history.slice(0, -1)
      );
    } catch (err) {
      if (requestId !== ordersRequestId.current) return;

      if (err.status === 401) {
        onSessionExpired();
      } else {
        setOrdersError(err.message);
      }
    } finally {
      if (requestId === ordersRequestId.current) {
        setOrdersLoading(false);
      }
    }
  }

  // ========================================
  // DISCOUNT SELECTION
  // ========================================

  function handleToggleOne(id) {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id]
    );
  }

  function handleToggleAll(checked, visibleIds) {
    setSelectedIds((prev) =>
      checked
        ? [...new Set([...prev, ...visibleIds])]
        : prev.filter((id) => !visibleIds.includes(id))
    );
  }

  function handleSelectActive() {
    setSelectedIds(
      discounts
        .filter(
          (discount) =>
            String(discount.status).toUpperCase() === "ACTIVE"
        )
        .map((discount) => discount.id)
    );

    setDiscountFilter("active");
  }

  const unselectedActiveIds = discounts
    .filter(
      (discount) =>
        String(discount.status).toUpperCase() === "ACTIVE" &&
        !selectedIds.includes(discount.id)
    )
    .map((discount) => discount.id);

  const selectedExpiredIds = selectedIds.filter((id) =>
    discounts.some(
      (discount) =>
        discount.id === id &&
        String(discount.status).toUpperCase() === "EXPIRED"
    )
  );

  // ========================================
  // DEACTIVATE DISCOUNTS
  // ========================================

  async function handleConfirmDeactivate() {
    if (!unselectedActiveIds.length) return;

    setSubmitting(true);
    setError("");

    try {
      const results = await bulkDeactivateApi(unselectedActiveIds);

      const successfulResults = results.filter(
        (result) => result.success
      );

      const failedResults = results.filter(
        (result) => !result.success
      );

      const succeededIds = successfulResults.map(
        (result) => result.id
      );

      if (successfulResults.length > 0) {
        const message =
          successfulResults.length === 1
            ? successfulResults[0].message ||
              "Discount deactivated successfully."
            : `${successfulResults.length} discounts deactivated successfully.`;

        showSuccessMessage(message);
      }

      setSelectedIds((prev) =>
        prev.filter((id) => !succeededIds.includes(id))
      );

      const refreshError = await loadAll();

      if (failedResults.length > 0) {
        const resultError = failedResults
          .map(
            (result) =>
              result.message ||
              "Failed to deactivate a discount."
          )
          .join(" ");

        setError(
          [resultError, refreshError].filter(Boolean).join(" ")
        );
      }

      setModalOpen(false);
    } catch (err) {
      handleRequestError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // ========================================
  // ACTIVATE DISCOUNTS
  // ========================================

  async function handleActivateSelected() {
    if (!selectedExpiredIds.length) return;

    setSubmitting(true);
    setError("");

    try {
      const results = await bulkActivateApi(selectedExpiredIds);

      const successfulResults = results.filter(
        (result) => result.success
      );

      const failedResults = results.filter(
        (result) => !result.success
      );

      const succeededIds = successfulResults.map(
        (result) => result.id
      );

      if (successfulResults.length > 0) {
        const message =
          successfulResults.length === 1
            ? successfulResults[0].message ||
              "Discount activated successfully."
            : `${successfulResults.length} discounts activated successfully.`;

        showSuccessMessage(message);
      }

      setSelectedIds((prev) =>
        prev.filter((id) => !succeededIds.includes(id))
      );

      const refreshError = await loadAll();

      if (failedResults.length > 0) {
        const resultError = failedResults
          .map(
            (result) =>
              result.message ||
              "Failed to activate a discount."
          )
          .join(" ");

        setError(
          [resultError, refreshError].filter(Boolean).join(" ")
        );
      }
    } catch (err) {
      handleRequestError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // ========================================
  // CLEAR ACTIVITY LOGS
  // ========================================

  async function handleClearLogs() {
    try {
      const updated = await clearActivityLogsApi();
      setLogs(updated);
    } catch (err) {
      handleRequestError(err);
    }
  }

  // ========================================
  // PAGE TITLE
  // ========================================

  const platformTitle = PLATFORM_TITLES.find(([prefix]) =>
    location.pathname === prefix || location.pathname.startsWith(prefix)
  )?.[1];

  const pageTitle = platformTitle ? platformTitle :
    currentPage === "dashboard"
      ? "Dashboard"
      : currentPage === "orders"
        ? "Orders"
        : currentPage === "influencer"
          ? "Influencer Management"
          : currentPage === "influencer-coupons"
            ? "Influencer Coupons"
            : currentPage === "influencer-report"
              ? "Influencer Report"
              : currentPage === "campaign"
                ? "Campaign Management"
                : currentPage === "campaigns"
                  ? "Campaigns"
                  : currentPage === "discounts-create"
                    ? "Create Discount"
                    : "Discounts";

  // ========================================
  // DISCOUNT FORM HANDLERS
  // ========================================

  const handleDiscountBack = () => {
    setEditingCampaign(null);
    setSelectedDiscountType("");
    setShowDiscountSelector(true);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("discountType");
        return next;
      },
      { replace: true }
    );
  };

  // Edit: campaign load karke Create page (edit mode) kholta hai.
  // List page (/campaigns) se bhi kaam karta hai.
  const handleEditCampaign = async (campaign) => {
    setEditingCampaignId(campaign.id);
    setError("");
    try {
      const data = await fetchInfluencerCampaignApi(campaign.id);
      setEditingCampaign(data);
      setSelectedDiscountType("DiscountCodeBasic");
      setShowDiscountSelector(false);
      navigate("/discounts-create?discountType=DiscountCodeBasic");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      handleRequestError(err);
    } finally {
      setEditingCampaignId("");
    }
  };

  const handleCancelCampaignEdit = () => setEditingCampaign(null);

const handleDiscountSubmit = async (discountType, payload) => {
    setSubmitting(true);
    setError("");

    try {
        console.log("Selected Discount:", discountType);
        console.log("Discount Payload:", payload);

        let result;

        switch (discountType) {
            case "DiscountCodeBasic":
                result = await createInfluencerCampaignCouponsApi(payload);
                break;

            case "DiscountCodeBxgy":
            case "DiscountAutomaticBxgy":
                result = await createDiscountApi({
                    ...payload,
                    discountType,
                });
                break;

            default:
                throw new Error(
                    `Save API is not connected for ${discountType}.`
                );
        }

        await loadAll();

        showSuccessMessage(
            result?.message || "Discount created successfully."
        );

        return result;

    } catch (err) {
        console.error("Discount Save Error:", err);
        handleRequestError(err);
        throw err;

    } finally {
        setSubmitting(false);
    }
};

  // ========================================
  // RENDER SELECTED DISCOUNT FORM
  // ========================================

 const renderSelectedDiscountForm = () => {
  return (
    <CreateDiscountPage
      discountType={selectedDiscountType}
      onSubmit={handleDiscountSubmit}
      onBack={handleDiscountBack}
      loading={submitting}
    />
  );
};

  // ========================================
  // DASHBOARD UI
  // ========================================

  return (
    <AdminLayout
      username={username}
      pageTitle={pageTitle}
      isDarkTheme={isDarkTheme}
      onThemeToggle={() =>
        setIsDarkTheme((current) => !current)
      }
      onLogout={onLogout}
    >
      <Routes>
        {/* DASHBOARD */}
        <Route
          path="/dashboard"
          element={
            <>
            <CampaignDashboard />
            <DashboardOverview
              data={{
                ...(analyticsData || {}),
                discounts,
              }}
              loading={analyticsLoading || loading}
              error={analyticsError || error}
            />
            </>
          }
        />

        {/* ORDERS */}
        <Route
          path="/orders"
          element={
            <OrdersOverview
              orders={orders}
              loading={ordersLoading}
              error={ordersError}
              discountCode={selectedOrderDiscount}
              hasNextPage={ordersPageInfo.hasNextPage}
              currentPage={ordersCursorHistory.length}
              onPreviousPage={() =>
                changeOrdersPage("previous")
              }
              onNextPage={() =>
                changeOrdersPage("next")
              }
            />
          }
        />

        {/* CREATE DISCOUNT */}
        <Route
  path="/discounts-create"
  element={
    <>
      {showDiscountSelector && (
        <CreateDiscountSelector
          onClose={() => navigate("/discounts")}
          onContinue={(type) => {
            setSelectedDiscountType(type);
            setShowDiscountSelector(false);

            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("discountType", type);
                return next;
              },
              { replace: true }
            );
          }}
        />
      )}

      {!showDiscountSelector && selectedDiscountType && (
        <div className="create-discount-page">
          {renderSelectedDiscountForm()}
        </div>
      )}
    </>
  }
/>

        {/* CAMPAIGN PLATFORM */}
        <Route path="/campaigns" element={<CampaignsPage />} />
        <Route path="/campaigns/new" element={<CampaignWizard />} />
        <Route path="/campaigns/templates" element={<TemplatesPage />} />
        <Route path="/campaigns/:id" element={<CampaignDetail />} />
        <Route path="/campaigns/:id/edit" element={<CampaignEdit />} />
        <Route path="/codes" element={<CodesPage />} />
        <Route path="/jobs/:id" element={<JobPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/activity-logs" element={<AuditLogPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/influencer/:id" element={<InfluencerProfile />} />

        {/* CLASSIC CAMPAIGN LIST (purana grouped view, edit purane form mein) */}
        <Route
          path="/campaigns/classic"
          element={
            <CampaignList
              onEditCampaign={handleEditCampaign}
              editingCampaignId={editingCampaignId}
            />
          }
        />

        {/* INFLUENCER MANAGEMENT */}
        <Route
          path="/influencer"
          element={<InfluencerList />}
        />

        {/* INFLUENCER COUPONS */}
        <Route
          path="/influencer-coupons"
          element={<InfluencerCouponManagement />}
        />

        {/* INFLUENCER REPORT */}
        <Route
          path="/influencer-report"
          element={<InfluencerReport />}
        />

        {/* CAMPAIGN MANAGEMENT */}
        <Route
          path="/campaign"
          element={
            <CampaignManagement
              onCancel={() => navigate("/dashboard")}
            />
          }
        />

        {/* DISCOUNT MANAGEMENT */}
        <Route
          path="/discounts"
          element={
            <DiscountManagement
              discounts={discounts}
              selectedIds={selectedIds}
              discountFilter={discountFilter}
              searchTerm={searchTerm}
              logs={logs}
              loading={loading}
              submitting={submitting}
              error={error}
              successMessage={successMessage}
              isSuccessMessageExiting={
                isSuccessMessageExiting
              }
              selectedExpiredIds={selectedExpiredIds}
              unselectedActiveIds={unselectedActiveIds}
              modalOpen={modalOpen}
              onRefresh={loadAll}
              onSearchChange={setSearchTerm}
              onFilterChange={setDiscountFilter}
              onSelectActive={handleSelectActive}
              onActivateSelected={handleActivateSelected}
              onRequestDeactivate={() =>
                setModalOpen(true)
              }
              onCancelDeactivate={() =>
                setModalOpen(false)
              }
              onToggleOne={handleToggleOne}
              onToggleAll={handleToggleAll}
              onClearLogs={handleClearLogs}
              onConfirmDeactivate={
                handleConfirmDeactivate
              }
            />
          }
        />

        {/* FALLBACK */}
        <Route
          path="*"
          element={<Navigate to="/dashboard" replace />}
        />
      </Routes>
    </AdminLayout>
  );
}

// ========================================
// LOGIN SCREEN
// (Private app: backend .env ke ADMIN_USER / ADMIN_PASSWORD se login)
// ========================================

function LoginScreen({ error, onLogin }) {
  const [loginUsername, setLoginUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const shownError = formError || error;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      await onLogin(loginUsername.trim(), password);
    } catch (err) {
      setFormError(err.message || "Login failed.");
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <div className="auth-mark" aria-hidden="true">
          DM
        </div>

        <span className="auth-eyebrow">
          Discount workspace
        </span>

        <h1>Sign in</h1>

        <p>Enter your admin username and password.</p>

        <label className="auth-field">
          <span>Username</span>
          <input
            type="text"
            autoComplete="username"
            value={loginUsername}
            onChange={(e) => setLoginUsername(e.target.value)}
            required
            autoFocus
          />
        </label>

        <label className="auth-field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {shownError && (
          <div className="auth-error" role="alert">
            {shownError}
          </div>
        )}

        <button
          className="auth-submit"
          type="submit"
          disabled={submitting || !loginUsername.trim() || !password}
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}

// ========================================
// MAIN APP
// ========================================

function AppContent() {
  const location = useLocation();

  const [isAuthenticated, setIsAuthenticated] =
    useState(false);

  const [username, setUsername] = useState("");
  const [isCheckingSession, setIsCheckingSession] =
    useState(true);

  const [authError, setAuthError] = useState("");

  // ========================================
  // CHECK LOGIN SESSION
  // (localStorage ka token backend par verify hota hai)
  // ========================================

  useEffect(() => {
    let cancelled = false;

    checkAdminSessionApi()
      .then((session) => {
        if (!cancelled) {
          setUsername(session.username || session.shop || "");
          setIsAuthenticated(true);
        }
      })
      .catch((err) => {
        // 401 = abhi login nahi hai; baaki errors dikhao
        if (!cancelled && err.status !== 401) {
          setAuthError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // ========================================
  // SESSION EXPIRED
  // ========================================

  const handleSessionExpired = useCallback(() => {
    setAuthError("Your session has expired. Please sign in again.");
    setIsAuthenticated(false);
  }, []);

  // Kisi bhi API par 401 aaye to login screen
  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, handleSessionExpired);
    return () =>
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleSessionExpired);
  }, [handleSessionExpired]);

  // ========================================
  // LOGIN / LOGOUT
  // ========================================

  const handleLogin = useCallback(async (loginUsername, password) => {
    const session = await loginAdminApi(loginUsername, password);
    setUsername(session.username || "");
    setAuthError("");
    setIsAuthenticated(true);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutAdminApi();
    } catch {
      // token local se hat chuka hai, bas login screen dikhao
    }
    setAuthError("");
    setUsername("");
    setIsAuthenticated(false);
  }, []);

  // ========================================
  // SESSION LOADING
  // ========================================

  if (isCheckingSession) {
    return (
      <main className="auth-page">
        <div className="auth-loading" role="status">
          <span className="auth-spinner" />
          Checking your session...
        </div>
      </main>
    );
  }

  // ========================================
  // NOT AUTHENTICATED
  // ========================================

  if (!isAuthenticated) {
    return <LoginScreen error={authError} onLogin={handleLogin} />;
  }

  // ========================================
  // ROOT PAGE
  // ========================================

  if (location.pathname === "/") {
    return <RootRedirect />;
  }

  // ========================================
  // AUTHENTICATED DASHBOARD
  // ========================================

  return (
    <Dashboard
      username={username}
      onLogout={handleLogout}
      onSessionExpired={handleSessionExpired}
    />
  );
}

// ========================================
// APP ENTRY POINT
// ========================================

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
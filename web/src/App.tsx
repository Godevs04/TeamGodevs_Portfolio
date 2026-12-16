import { lazy, Suspense } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster as HotToaster } from "react-hot-toast";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { LocalePricingProvider } from "@/contexts/LocalePricingContext";
import RouterBridge from "@/components/layout/RouterBridge";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  ADMIN_PATH,
  ENROLL_PATH,
  COLLEGE_INTAKE_PATH,
  IS_COLLEGE_PROJECT,
  PAYMENT_PATH,
  STUDENT_PROJECTS_PATH,
} from "@/lib/features";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";

const StudentProjects = lazy(() => import("./pages/StudentProjects"));
const CollegeIntake = lazy(() => import("./pages/CollegeIntake"));
const Payment = lazy(() => import("./pages/Payment"));
const BalancePayment = lazy(() => import("./pages/BalancePayment"));
const Enroll = lazy(() => import("./pages/Enroll"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminShell = lazy(() => import("./pages/admin/AdminShell"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminStudents = lazy(() => import("./pages/admin/AdminStudents"));
const AdminPipeline = lazy(() => import("./pages/admin/AdminPipeline"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminOffers = lazy(() => import("./pages/admin/AdminOffers"));
const AdminAcademicProjects = lazy(() => import("./pages/admin/AdminAcademicProjects"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider defaultTheme="light">
      <LocalePricingProvider>
        <TooltipProvider>
          <HotToaster position="top-right" />
          <ErrorBoundary>
          <BrowserRouter>
            <RouterBridge />
            <Routes>
              <Route path="/" element={<Index />} />
              {IS_COLLEGE_PROJECT && (
                <>
                  <Route
                    path={STUDENT_PROJECTS_PATH}
                    element={
                      <Suspense fallback={<div className="min-h-screen bg-background" />}>
                        <StudentProjects />
                      </Suspense>
                    }
                  />
                  <Route
                    path={ENROLL_PATH}
                    element={
                      <Suspense fallback={<div className="min-h-screen bg-background" />}>
                        <Enroll />
                      </Suspense>
                    }
                  />
                  <Route
                    path={COLLEGE_INTAKE_PATH}
                    element={
                      <Suspense fallback={<div className="min-h-screen bg-background" />}>
                        <CollegeIntake />
                      </Suspense>
                    }
                  />
                </>
              )}
              <Route
                path={PAYMENT_PATH}
                element={
                  <Suspense fallback={<div className="min-h-screen bg-background" />}>
                    <Payment />
                  </Suspense>
                }
              />
              <Route
                path="/pay/balance/:token"
                element={
                  <Suspense fallback={<div className="min-h-screen bg-background" />}>
                    <BalancePayment />
                  </Suspense>
                }
              />
              <Route
                path={`${ADMIN_PATH}/login`}
                element={
                  <Suspense fallback={<div className="admin-console min-h-screen bg-[#f5f6f8]" />}>
                    <AdminLogin />
                  </Suspense>
                }
              />
              <Route
                path={ADMIN_PATH}
                element={
                  <Suspense fallback={<div className="admin-console min-h-screen bg-[#f5f6f8]" />}>
                    <AdminShell />
                  </Suspense>
                }
              >
                <Route
                  index
                  element={
                    <Suspense fallback={null}>
                      <AdminDashboard />
                    </Suspense>
                  }
                />
                <Route
                  path="students"
                  element={
                    <Suspense fallback={null}>
                      <AdminStudents />
                    </Suspense>
                  }
                />
                <Route
                  path="academic"
                  element={
                    <Suspense fallback={null}>
                      <AdminAcademicProjects />
                    </Suspense>
                  }
                />
                <Route
                  path="pipeline"
                  element={
                    <Suspense fallback={null}>
                      <AdminPipeline />
                    </Suspense>
                  }
                />
                <Route
                  path="payments"
                  element={
                    <Suspense fallback={null}>
                      <AdminPayments />
                    </Suspense>
                  }
                />
                <Route
                  path="offers"
                  element={
                    <Suspense fallback={null}>
                      <AdminOffers />
                    </Suspense>
                  }
                />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
          </ErrorBoundary>
        </TooltipProvider>
      </LocalePricingProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;

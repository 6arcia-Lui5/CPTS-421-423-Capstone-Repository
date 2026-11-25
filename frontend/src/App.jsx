import { Navigate, Route, Routes } from "react-router";
import { lazy, Suspense } from "react";
import HomePage from "./pages/HomePage";
import CollectionPage from "./pages/CollectionPage";
import CollectionDetailPage from "./pages/CollectionDetailPage";
import ImportPage from "./pages/ImportPage";
import DiscoveriesPage from "./pages/DiscoveriesPage";
import ReviewQueuePage from "./pages/ReviewQueuePage";
import RecordPage from "./pages/RecordPage";
import ProfilePage from "./pages/ProfilePage";
import CreatePage from "./pages/CreatePage";
import EditRecordPage from "./pages/EditRecordPage";
import LoginPage from "./pages/LoginPage";
import SearchPage from "./pages/SearchPage";
import MuseumTermsPage from "./pages/MuseumTermsPage";
import RequireSignIn from "./components/RequireSignIn";
import RequireSiteAccess from "./components/RequireSiteAccess";
import AppLayout from "./components/AppLayout";
import useAuthReq from "../hooks/useAuthReq";
const ExplorePage = lazy(() => import("./pages/ExplorePage"));

function App() {
  useAuthReq();

  return (
    <Routes>
      <Route path="/login/*" element={<LoginPage />} />
      {import.meta.env.DEV && <Route path="/signup/*" element={<LoginPage mode="signup" />} />}
      <Route element={<RequireSiteAccess />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/collections" element={<CollectionPage />} />
          <Route path="/collections/:id" element={<CollectionDetailPage />} />
          <Route path="/record/:id" element={<RecordPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/explore" element={<Suspense fallback={<p role="status">Loading explorer…</p>}><ExplorePage /></Suspense>} />
          <Route path="/terms" element={<MuseumTermsPage />} />
          {!import.meta.env.DEV && (
            <Route path="/signup/*" element={
              <p>Account creation is available only in the local development environment.</p>
            } />
          )}
          <Route element={<RequireSignIn />}>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/create" element={<CreatePage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/discoveries" element={<DiscoveriesPage />} />
            <Route path="/review" element={<ReviewQueuePage />} />
            <Route path="/edit/:id" element={<EditRecordPage />} />
            <Route path="/edit" element={<EditRecordPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

export default App;

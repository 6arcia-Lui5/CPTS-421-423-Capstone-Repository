import { Outlet } from "react-router";
import Navbar from "./Navbar";

export default function AppLayout() {
  return (
    <div className="min-h-screen bg-base-100">
      <Navbar />

      <main id="main-content" tabIndex={-1} className="catalog-main">
        <Outlet />
      </main>
    </div>
  );
}

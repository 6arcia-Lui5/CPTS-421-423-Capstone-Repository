import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { UserButton, useAuth } from "@clerk/react";
import { ChevronDown, DraftingCompass, FilePlus, Plus, Upload, UserRound } from "lucide-react";
import { useResearchAccess } from "../../hooks/useResearchAccess";

function AddArtifacts() {
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = event => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  return <div ref={container} className="add-artifacts">
    <button type="button" className="add-toggle" aria-expanded={open} aria-controls="add-artifact-links" ref={toggle} onClick={() => setOpen(value => !value)}>
      <Plus size={15} aria-hidden="true" /> Add artifacts <ChevronDown size={13} aria-hidden="true" />
    </button>
    <div id="add-artifact-links" className="add-links" hidden={!open}>
      <Link to="/create" onClick={() => setOpen(false)}><FilePlus size={17} aria-hidden="true" /> New record</Link>
      <Link to="/import" onClick={() => setOpen(false)}><Upload size={17} aria-hidden="true" /> Import records</Link>
    </div>
  </div>;
}

export default function Navbar() {
  const { isLoaded, isSignedIn } = useAuth();
  const access = useResearchAccess();
  const { pathname } = useLocation();
  const inCatalog = ["/", "/search", "/explore"].includes(pathname);
  return <header className="catalog-masthead">
    <a className="skip-catalog" href="#main-content">Skip to content</a>
    <nav aria-label="Main navigation" className="catalog-nav">
      <Link to="/" className="catalog-brand"><DraftingCompass size={22} aria-hidden="true" />The Artifact Site</Link>
      {isLoaded && isSignedIn && <>
        <div className="catalog-sections">
          <Link to="/search" className={inCatalog ? "active" : undefined}
            aria-current={inCatalog ? (pathname === "/search" ? "page" : "location") : undefined}>Catalog</Link>
          <NavLink to="/discoveries">Discoveries</NavLink>
          <NavLink to="/collections">Collections</NavLink>
          {access.data?.canReview && <NavLink to="/review" aria-label="Review submissions">Review</NavLink>}
        </div>
        <div className="catalog-account">
          <AddArtifacts key={pathname} />
          <UserButton><UserButton.MenuItems><UserButton.Link label="Profile" labelIcon={<UserRound size={16} />} href="/profile" /></UserButton.MenuItems></UserButton>
        </div>
      </>}
      {isLoaded && !isSignedIn && <div className="catalog-account"><Link to="/login">Sign in</Link>{import.meta.env.DEV && <Link to="/signup">Sign up</Link>}</div>}
    </nav>
  </header>;
}

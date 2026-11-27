// The app shell's header.
//
// Two destinations, so the navigation is two links and no more. The help modal
// that used to live up here is gone: what it explained now sits next to the
// thing it explains -- what the chart is drawing, what the filters mean, what
// the score rests on -- where it is read rather than sought out.

import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { PUBLICATION } from '../config/publication';
import '../styles/Navbar.css';

const LINKS = [
  { to: '/', label: 'Registry', end: true },
  { to: '/calculator', label: 'Calculator' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // A route change should not leave the mobile menu hanging open over the page
  // it just navigated to.
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="navbar">
      <div className="navbar__inner">
        <Link to="/" className="navbar__brand">
          <img src="/favicon.ico" alt="" className="navbar__logo" aria-hidden="true" />
          <span className="navbar__title">
            Wolfram Syndrome severity
            <span className="navbar__subtitle">Urano Lab, WashU</span>
          </span>
        </Link>

        <nav className="navbar__nav" aria-label="Main">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `navbar__link${isActive ? ' is-active' : ''}`
              }
            >
              {link.label}
            </NavLink>
          ))}
          <a
            className="navbar__link navbar__link--external"
            href={PUBLICATION.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Paper
          </a>
        </nav>

        <button
          type="button"
          className={`navbar__toggle${open ? ' is-open' : ''}`}
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>
      </div>

      {open ? (
        <nav className="navbar__mobile" aria-label="Main">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `navbar__mobile-link${isActive ? ' is-active' : ''}`
              }
            >
              {link.label}
            </NavLink>
          ))}
          <a
            className="navbar__mobile-link"
            href={PUBLICATION.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Paper
          </a>
        </nav>
      ) : null}
    </header>
  );
}

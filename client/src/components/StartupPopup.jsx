import React, { useState, useEffect } from 'react';
import '../styles/StartupPopup.css';

function StartupPopup() {
  const [showPopup, setShowPopup] = useState(false);

  useEffect(() => {
    // Check if popup has been shown before
    const hasSeenPopup = localStorage.getItem('hasSeenStartupPopup');
    
    if (!hasSeenPopup) {
      // Show popup on first load
      setShowPopup(true);
    }
  }, []);

  const handleClose = () => {
    setShowPopup(false);
    // Mark that user has seen the popup
    localStorage.setItem('hasSeenStartupPopup', 'true');
  };

  if (!showPopup) {
    return null;
  }

  return (
    <div className="overlay" onClick={handleClose}>
      <div className="modal startup-popup" onClick={(e) => e.stopPropagation()}>
        <button className="modal__close" onClick={handleClose}>×</button>
        <div className="modal__body stack">
          <h2>Welcome!</h2>
          <p>
            Please note, the application may take 30-60 seconds to load initially as the server starts up. After that it will function normally.
          </p>
          <p>
            Thanks for your patience!
          </p>
          <button className="btn btn--primary" onClick={handleClose}>
            Got it!
          </button>
        </div>
      </div>
    </div>
  );
}

export default StartupPopup;


import React, { useEffect, useState } from "react";
import { User } from "lucide-react";

/**
 * The rider's round picture. With no photo (or one that cannot load) it shows a plain person icon,
 * never a broken-image symbol.
 */
const RiderAvatar = ({ src, alt = "Profile", className = "", iconSize = 28 }) => {
  const [failed, setFailed] = useState(false);

  // a new picture (just chosen or just saved) gets a fresh try
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        data-testid="rider-avatar-fallback"
        className={`flex items-center justify-center bg-gray-100 text-gray-400 ${className}`}
        aria-label={alt}
      >
        <User size={iconSize} />
      </div>
    );
  }

  return <img src={src} alt={alt} className={`object-cover bg-gray-100 ${className}`} onError={() => setFailed(true)} />;
};

export default RiderAvatar;

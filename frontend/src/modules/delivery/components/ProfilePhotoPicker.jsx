import React from "react";
import { Camera } from "lucide-react";
import RiderAvatar from "./RiderAvatar";

/**
 * The round picture on Personal Details.
 * The camera (change picture) is there ONLY while the rider is editing: first Edit, then change the picture,
 * then Save. Outside editing the picture is just shown.
 */
const ProfilePhotoPicker = ({ src, isEditing, hasNewPhoto, disabled, inputRef, onPick }) => (
  <div className="flex flex-col items-center">
    <div className="relative">
      <div className="w-24 h-24 rounded-full p-1 bg-white shadow-md border border-[#6666FF]/20">
        <RiderAvatar src={src} alt="Profile" iconSize={40} className="w-full h-full rounded-full" />
      </div>
      {isEditing && (
        <>
          <button
            type="button"
            onClick={() => inputRef?.current?.click()}
            disabled={disabled}
            aria-label="Change profile photo"
            data-testid="change-photo-button"
            className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#6666FF] text-white flex items-center justify-center shadow-md border-2 border-white active:scale-95 transition-transform disabled:opacity-60"
          >
            <Camera size={15} />
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            data-testid="photo-input"
            onChange={onPick}
          />
        </>
      )}
    </div>
    {isEditing && (
      <p className="mt-2 text-xs text-gray-500 font-medium" data-testid="photo-hint">
        {hasNewPhoto ? "New picture chosen. Press Save to keep it." : "Tap the camera to choose a picture from your phone."}
      </p>
    )}
  </div>
);

export default ProfilePhotoPicker;

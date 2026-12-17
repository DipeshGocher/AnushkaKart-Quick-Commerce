import handleResponse from "../utils/helper.js";
import { geocodeAddress, geocodePlaceId, reverseGeocodeCoords, autocompletePlaces, placeDetails } from "../services/mapsGeocodeService.js";

export const geocodeAddressController = async (req, res) => {
  try {
    const address = String(req.query.address || "").trim();
    const placeId = String(req.query.placeId || "").trim();
    const country = req.query.country ? String(req.query.country).trim() : undefined;

    if (!placeId && (!address || address.length < 3)) {
      return handleResponse(res, 400, "address or placeId query param is required", {
        error: { code: "ADDRESS_REQUIRED", message: "address query param is required" },
      });
    }

    const result = placeId
      ? await geocodePlaceId(placeId)
      : await geocodeAddress(address, { country });

    return handleResponse(res, 200, "Geocoded", {
      location: { lat: result.lat, lng: result.lng },
      formattedAddress: result.formattedAddress,
      placeId: result.placeId,
      types: result.types,
    });
  } catch (e) {
    const status = e.statusCode || 500;
    return handleResponse(res, status, e.message || "Geocoding failed", {
      error: {
        code: e.code || "GEOCODE_FAILED",
        message: e.message || "Geocoding failed",
      },
    });
  }
};

export const reverseGeocodeController = async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return handleResponse(res, 400, "lat and lng query params are required", {
        error: { code: "COORDS_REQUIRED", message: "lat and lng query params are required" },
      });
    }

    const result = await reverseGeocodeCoords(lat, lng);

    return handleResponse(res, 200, "Reverse geocoded", result);
  } catch (e) {
    const status = e.statusCode || 500;
    return handleResponse(res, status, e.message || "Reverse geocoding failed", {
      error: {
        code: e.code || "GEOCODE_FAILED",
        message: e.message || "Reverse geocoding failed",
      },
    });
  }
};


// Address suggestions (native customer app). Public like reverse-geocode, rate limited by mapsRateLimit.
export const autocompleteController = async (req, res) => {
  try {
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const radius = req.query.radius !== undefined ? Number(req.query.radius) : undefined;
    const predictions = await autocompletePlaces(req.query.input, {
      lat,
      lng,
      radius,
      geocodeOnly: req.query.types === "geocode",
    });
    return handleResponse(res, 200, "Suggestions", { predictions });
  } catch (e) {
    const status = e.statusCode || 500;
    return handleResponse(res, status, e.message || "Search failed", {
      error: { code: e.code || "PLACES_FAILED", message: e.message || "Search failed" },
    });
  }
};

// One suggestion -> coordinates + city / state / pincode (native customer app).
export const placeDetailsController = async (req, res) => {
  try {
    const result = await placeDetails(req.query.placeId);
    return handleResponse(res, 200, "Place", result);
  } catch (e) {
    const status = e.statusCode || 500;
    return handleResponse(res, status, e.message || "Place lookup failed", {
      error: { code: e.code || "PLACE_FAILED", message: e.message || "Place lookup failed" },
    });
  }
};

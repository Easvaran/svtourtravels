"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, User, Phone, Calendar, Clock, AlertCircle, Loader2, ArrowLeftRight, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";
import toast from "react-hot-toast";

import SafeImage from "./SafeImage";
import PaymentSection from "@/components/booking/PaymentSection";
import PaymentButton, { type TaxiBookingDraft } from "@/components/payment/PaymentButton";

interface GooglePlace {
  id?: string;
  formattedAddress?: string;
  displayName?: { text: string };
  location?: { lat(): number; lng(): number };
  fetchFields(options: { fields: string[] }): Promise<void>;
}

interface GooglePlacePrediction {
  placeId: string;
  text: { text: string };
  toPlace(): GooglePlace;
}

interface GooglePlacesLibrary {
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string;
      includedRegionCodes: string[];
      language: string;
      region: string;
      sessionToken: object;
    }): Promise<{ suggestions: Array<{ placePrediction?: GooglePlacePrediction }> }>;
  };
  AutocompleteSessionToken: new () => object;
}

interface GoogleMapsNamespace {
  importLibrary?: (name: "places") => Promise<GooglePlacesLibrary>;
  places?: GooglePlacesLibrary;
}

interface SelectedLocation {
  placeId: string | null;
  label: string;
  lat: number;
  lng: number;
}

interface RouteResult {
  distanceMeters: number;
  durationSeconds: number;
  pairKey: string;
}

let placesLibraryPromise: Promise<GooglePlacesLibrary> | null = null;

declare global {
  interface Window {
    google?: {
      maps: GoogleMapsNamespace;
    };
    __svTourMapsApiLoaded?: () => void;
  }
}

const loadPlacesLibrary = async (): Promise<GooglePlacesLibrary> => {
  if (!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) {
    throw new Error("Google Places is not configured.");
  }

  if (!placesLibraryPromise) {
    placesLibraryPromise = new Promise<void>((resolve, reject) => {
      const maps = window.google?.maps;
      if (typeof maps?.importLibrary === "function" || maps?.places?.AutocompleteSuggestion) {
        resolve();
        return;
      }

      if (maps) {
        reject(new Error("Google Maps loaded without Places Autocomplete. Check the browser key, Maps JavaScript API, Places API (New), billing, and referrer restrictions."));
        return;
      }

      const existingScript = document.querySelector<HTMLScriptElement>("script[data-google-maps-places='true']");
      if (existingScript) {
        reject(new Error("Google Maps is already loading but has not initialized. Reload the page and check the browser key and API restrictions."));
        return;
      }

      const script = document.createElement("script");
      const params = new URLSearchParams({
        key: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!,
        libraries: "places",
        loading: "async",
        callback: "__svTourMapsApiLoaded",
        v: "weekly",
      });
      script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
      script.async = true;
      script.defer = true;
      script.dataset.googleMapsPlaces = "true";
      window.__svTourMapsApiLoaded = () => {
        delete window.__svTourMapsApiLoaded;
        resolve();
      };
      script.addEventListener(
        "error",
        () => {
          delete window.__svTourMapsApiLoaded;
          reject(new Error("Google Maps could not be loaded. Check the browser key, Maps JavaScript API, billing, and referrer restrictions."));
        },
        { once: true }
      );
      document.head.appendChild(script);
    }).then(async () => {
      const maps = window.google?.maps;
      if (typeof maps?.importLibrary === "function") {
        return maps.importLibrary("places");
      }
      if (maps?.places?.AutocompleteSuggestion) {
        return maps.places;
      }
      throw new Error("Google Maps loaded without Places Autocomplete. Check the browser key, Maps JavaScript API, Places API (New), billing, and referrer restrictions.");
    }).catch((error: unknown) => {
      placesLibraryPromise = null;
      throw error;
    });
  }

  return placesLibraryPromise;
};

const getLocationKey = (location: SelectedLocation) =>
  `${location.placeId || "coordinates"}:${location.lat},${location.lng}`;

const formatDuration = (durationSeconds: number) => {
  const totalMinutes = Math.ceil(durationSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} hr ${minutes} min` : `${minutes} min`;
};

const normalizeConfiguredAmount = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
};

const TaxiQuoteForm = ({ className = "" }: { className?: string }) => {
  const [tripType, setTripType] = useState<"one-way" | "round-trip">("one-way");
  const [loading, setLoading] = useState(false);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    pickupCity: "",
    dropCity: "",
    name: "",
    phone: "",
    date: "",
    time: "",
    vehicleId: "",
    returnDate: "",
  });
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: Details & Vehicle, 2: Summary, 3: Success
  const [bookingId, setBookingId] = useState("");
  const [paymentType, setPaymentType] = useState<"enquiry" | "advance" | "full">("advance");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [checkoutStarted, setCheckoutStarted] = useState(false);

  const resetForm = () => {
    setFormData({
      pickupCity: "",
      dropCity: "",
      name: "",
      phone: "",
      date: "",
      time: "",
      vehicleId: "",
      returnDate: "",
    });
    setPickupPlace(null);
    setDropPlace(null);
    placeSelectionRequestId.current = { pickup: placeSelectionRequestId.current.pickup + 1, drop: placeSelectionRequestId.current.drop + 1 };
    geolocationRequestId.current += 1;
    setIsLocating(false);
    setActiveLocation(null);
    setSuggestions([]);
    setRouteResult(null);
    setRouteStatus("idle");
    setRouteError("");
    setErrors({});
    setStep(1);
    setPaymentType("advance");
    setTermsAccepted(false);
    setWhatsappConsent(false);
    setCheckoutStarted(false);
    setIsSubmitted(false);
    // Generate a new booking ID for the next booking
    setBookingId("BDTO" + Math.floor(1000 + Math.random() * 9000));
  };

  useEffect(() => {
    // Generate a random booking ID like BDTO2990
    const randomId = "BDTO" + Math.floor(1000 + Math.random() * 9000);
    setBookingId(randomId);
  }, []);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);

  const [pickupPlace, setPickupPlace] = useState<SelectedLocation | null>(null);
  const [dropPlace, setDropPlace] = useState<SelectedLocation | null>(null);
  const [activeLocation, setActiveLocation] = useState<"pickup" | "drop" | null>(null);
  const [suggestions, setSuggestions] = useState<GooglePlacePrediction[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState("");
  const [isLocating, setIsLocating] = useState(false);
  const [routeStatus, setRouteStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeError, setRouteError] = useState("");
  const [routeRetry, setRouteRetry] = useState(0);
  const autocompleteRequestId = useRef(0);
  const routeRequestId = useRef(0);
  const inFlightRouteRequests = useRef(new Map<string, Promise<{ distanceMeters: number; durationSeconds: number }>>());
  const placeSelectionRequestId = useRef({ pickup: 0, drop: 0 });
  const geolocationRequestId = useRef(0);
  const sessionTokens = useRef<{ pickup: object | null; drop: object | null }>({ pickup: null, drop: null });
  const selectedPlace = activeLocation === "pickup" ? pickupPlace : dropPlace;
  const activeLocationText = activeLocation === "pickup" ? formData.pickupCity : formData.dropCity;
  const currentPairKey = formData.pickupCity.trim() && formData.dropCity.trim()
    ? `${pickupPlace ? getLocationKey(pickupPlace) : `address:${formData.pickupCity.trim()}`}>${dropPlace ? getLocationKey(dropPlace) : `address:${formData.dropCity.trim()}`}`
    : "";
  const hasCurrentRoute = Boolean(
    routeStatus === "success" &&
    routeResult &&
    currentPairKey &&
    routeResult.pairKey === currentPairKey
  );
  const actualDistanceKm = hasCurrentRoute && routeResult ? routeResult.distanceMeters / 1000 : 0;
  const distance = hasCurrentRoute && routeResult
    ? Math.max(130, Math.ceil(routeResult.distanceMeters / 1000))
    : 0;
  const selectedVehicle = vehicles.find((vehicle) => vehicle._id === formData.vehicleId);
  const ratePerKm = normalizeConfiguredAmount(selectedVehicle?.oneWayPrice);
  const oneTimeAllowance = normalizeConfiguredAmount(selectedVehicle?.oneWayBeta);
  const distanceCharge = Math.round(distance * ratePerKm);
  const totalFare = distanceCharge + oneTimeAllowance;

  useEffect(() => {
    let active = true;
    loadPlacesLibrary()
      .then(() => {
        if (active) {
          setMapsReady(true);
          setMapsError("");
        }
      })
      .catch((error: unknown) => {
        if (active) setMapsError(error instanceof Error ? error.message : "Google Places could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const requestId = ++autocompleteRequestId.current;
    if (!activeLocation || selectedPlace || !mapsReady || activeLocationText.trim().length < 2) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }

    setSuggestions([]);
    setSuggestionsLoading(false);
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        const places = await loadPlacesLibrary();
        const tokenKey = activeLocation;
        const sessionToken = sessionTokens.current[tokenKey] ||
          (sessionTokens.current[tokenKey] = new places.AutocompleteSessionToken());
        const response = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: activeLocationText.trim(),
          includedRegionCodes: ["in"],
          language: "en",
          region: "in",
          sessionToken,
        });
        if (requestId === autocompleteRequestId.current) {
          setMapsError("");
          setSuggestions(
            response.suggestions
              .map((suggestion) => suggestion.placePrediction)
              .filter((prediction): prediction is GooglePlacePrediction => Boolean(prediction))
          );
        }
      } catch (error) {
        if (requestId === autocompleteRequestId.current) {
          setSuggestions([]);
          const message = error instanceof Error ? error.message : "";
          setMapsError(/PERMISSION_DENIED|REQUEST_DENIED|403|caller does not have permission/i.test(message)
            ? "Google Places access was denied. You can still enter pickup and destination addresses manually. Check Places API (New), billing, and browser key restrictions."
            : message || "Google Places is unavailable. You can still enter pickup and destination addresses manually.");
        }
      } finally {
        if (requestId === autocompleteRequestId.current) setSuggestionsLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      autocompleteRequestId.current += 1;
    };
  }, [activeLocation, activeLocationText, mapsReady, selectedPlace]);

  useEffect(() => {
    const requestId = ++routeRequestId.current;
    const pickupValue = pickupPlace?.placeId
      ? { placeId: pickupPlace.placeId }
      : pickupPlace
        ? { lat: pickupPlace.lat, lng: pickupPlace.lng }
        : formData.pickupCity.trim().length >= 3
          ? { address: formData.pickupCity.trim() }
          : null;
    const dropValue = dropPlace?.placeId
      ? { placeId: dropPlace.placeId }
      : dropPlace
        ? { lat: dropPlace.lat, lng: dropPlace.lng }
        : formData.dropCity.trim().length >= 3
          ? { address: formData.dropCity.trim() }
          : null;
    if (!pickupValue || !dropValue) {
      setRouteResult(null);
      setRouteStatus("idle");
      setRouteError("");
      setErrors((previous) => ({ ...previous, route: "" }));
      return;
    }

    const pairKey = currentPairKey;
    setRouteResult(null);
    setRouteError("");
    setRouteStatus("loading");
    setErrors((previous) => ({ ...previous, route: "" }));

    let request = inFlightRouteRequests.current.get(pairKey);
    if (!request) {
      request = fetch("/api/maps/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: pickupValue,
          destination: dropValue,
        }),
      })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Unable to calculate this route.");
          return data as { distanceMeters: number; durationSeconds: number };
        })
        .finally(() => {
          if (inFlightRouteRequests.current.get(pairKey) === request) {
            inFlightRouteRequests.current.delete(pairKey);
          }
        });
      inFlightRouteRequests.current.set(pairKey, request);
    }

    request
      .then((result) => {
        if (requestId !== routeRequestId.current) return;
        if (
          !Number.isFinite(result.distanceMeters) ||
          result.distanceMeters <= 0 ||
          !Number.isFinite(result.durationSeconds) ||
          result.durationSeconds < 0
        ) {
          setRouteError("Google did not return a valid driving route.");
          setRouteStatus("error");
          return;
        }
        setRouteResult({ ...result, pairKey });
        setRouteStatus("success");
        setErrors((previous) => ({ ...previous, route: "" }));
      })
      .catch((error: unknown) => {
        if (requestId !== routeRequestId.current) return;
        setRouteError(error instanceof Error ? error.message : "Unable to calculate this route.");
        setRouteStatus("error");
      });
  }, [pickupPlace, dropPlace, formData.pickupCity, formData.dropCity, currentPairKey, routeRetry]);

  useEffect(() => {
    fetch("/api/vehicles")
      .then((res) => res.json())
      .then((data) => {
        const activeVehicles = data.filter((v: any) => v.status === "active");
        setVehicles(activeVehicles);
      })
      .catch((err) => console.error("Error fetching vehicles:", err));
  }, []);

  // Effect to handle URL changes (pre-selecting vehicle)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const handleUrlChange = () => {
      const params = new URLSearchParams(window.location.search);
      const preSelectedId = params.get("vehicleId");
      if (preSelectedId && vehicles.some((v: any) => v._id === preSelectedId)) {
        setFormData(prev => ({ ...prev, vehicleId: preSelectedId }));
      }
    };

    handleUrlChange();
    window.addEventListener('popstate', handleUrlChange);
    return () => window.removeEventListener('popstate', handleUrlChange);
  }, [vehicles]); // Re-run when vehicles are loaded or URL changes

  const normalizePhoneNumber = (phone: string) => {
    const cleaned = phone.replace(/[\s()-]/g, "");
    return /^[6-9]\d{9}$/.test(cleaned) ? `+91${cleaned}` : cleaned;
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.pickupCity) newErrors.pickupCity = "Pickup location is required";
    else if (formData.pickupCity.trim().length < 3) newErrors.pickupCity = "Enter a more specific pickup address";
    if (!formData.dropCity) newErrors.dropCity = "Drop location is required";
    else if (formData.dropCity.trim().length < 3) newErrors.dropCity = "Enter a more specific destination";
    if (formData.name.trim().length < 2) newErrors.name = "Name is required";
    const cleanedPhone = formData.phone.replace(/[\s()-]/g, "");
    if (!/^(\+[1-9]\d{7,14}|[6-9]\d{9})$/.test(cleanedPhone)) {
      newErrors.phone = "Enter a valid 10-digit Indian mobile number or include country code, e.g. +919876543210";
    }
    if (!formData.date) newErrors.date = "Date is required";
    if (!formData.time) newErrors.time = "Time is required";
    if (tripType === "round-trip" && !formData.returnDate) newErrors.returnDate = "Return date is required";
    if (tripType === "round-trip" && formData.returnDate && formData.returnDate < formData.date) {
      newErrors.returnDate = "Return date must be on or after the pickup date";
    }
    if (!formData.vehicleId) newErrors.vehicleId = "Please fill the details above first";
    if (formData.pickupCity.trim().length >= 3 && formData.dropCity.trim().length >= 3 && !hasCurrentRoute) {
      newErrors.route = routeStatus === "loading"
        ? "Wait for the driving route to finish calculating"
        : routeError || "A successful driving route is required for a quote";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (name === "pickupCity" || name === "dropCity") {
      if (name === "pickupCity") {
        placeSelectionRequestId.current.pickup += 1;
        geolocationRequestId.current += 1;
        setIsLocating(false);
      } else {
        placeSelectionRequestId.current.drop += 1;
      }
      setActiveLocation(name === "pickupCity" ? "pickup" : "drop");
      setSuggestions([]);
      setRouteResult(null);
      setRouteStatus("idle");
      setRouteError("");
      setErrors((previous) => ({ ...previous, [name]: "", route: "" }));
      if (name === "pickupCity") setPickupPlace(null);
      else setDropPlace(null);
    }
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: "" }));
    }
  };

  const selectPlace = async (field: "pickup" | "drop", prediction: GooglePlacePrediction) => {
    const requestId = ++placeSelectionRequestId.current[field];
    if (field === "pickup") {
      geolocationRequestId.current += 1;
      setIsLocating(false);
    }
    try {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ["id", "formattedAddress", "displayName", "location"] });
      if (requestId !== placeSelectionRequestId.current[field]) return;
      const lat = place.location?.lat();
      const lng = place.location?.lng();
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        throw new Error("Google did not return coordinates for that location. Please choose another suggestion.");
      }

      const label = place.formattedAddress || place.displayName?.text || prediction.text.text;
      const selectedLocation = { placeId: place.id || prediction.placeId, label, lat, lng };
      if (field === "pickup") {
        setPickupPlace(selectedLocation);
        setFormData((prev) => ({ ...prev, pickupCity: label }));
      } else {
        setDropPlace(selectedLocation);
        setFormData((prev) => ({ ...prev, dropCity: label }));
      }
      sessionTokens.current[field] = null;
      setActiveLocation(null);
      setSuggestions([]);
      setRouteResult(null);
      setRouteError("");
      setErrors((prev) => ({ ...prev, [`${field}City`]: "" }));
    } catch (error) {
      if (requestId !== placeSelectionRequestId.current[field]) return;
      toast.error(error instanceof Error ? error.message : "Unable to select that location.");
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Location is unavailable in this browser. You can still enter a pickup city.");
      return;
    }

    const requestId = ++geolocationRequestId.current;
    placeSelectionRequestId.current.pickup += 1;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (requestId !== geolocationRequestId.current) return;
        setIsLocating(false);
        const { latitude: lat, longitude: lng } = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          toast.error("Your device returned an invalid location. Please enter a pickup city.");
          return;
        }

        const currentLocation = { placeId: null, label: "Current location", lat, lng };
        setPickupPlace(currentLocation);
        setFormData((prev) => ({ ...prev, pickupCity: currentLocation.label }));
        setActiveLocation(null);
        setSuggestions([]);
        setRouteResult(null);
        setRouteError("");
        setErrors((prev) => ({ ...prev, pickupCity: "" }));
      },
      (error) => {
        if (requestId !== geolocationRequestId.current) return;
        setIsLocating(false);
        const message = error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. You can still enter a pickup city."
          : error.code === error.TIMEOUT
            ? "Finding your location timed out. Please try again or enter a pickup city."
            : "Your location is unavailable. You can still enter a pickup city.";
        toast.error(message);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const swapLocations = () => {
    if (!pickupPlace || !dropPlace) return;
    placeSelectionRequestId.current = { pickup: placeSelectionRequestId.current.pickup + 1, drop: placeSelectionRequestId.current.drop + 1 };
    geolocationRequestId.current += 1;
    setIsLocating(false);
    setPickupPlace(dropPlace);
    setDropPlace(pickupPlace);
    setFormData((prev) => ({
      ...prev,
      pickupCity: prev.dropCity,
      dropCity: prev.pickupCity,
    }));
    sessionTokens.current = { pickup: null, drop: null };
    setRouteResult(null);
    setRouteError("");
    setErrors((prev) => ({ ...prev, pickupCity: "", dropCity: "", route: "" }));
  };

  const handleVehicleSelect = (id: string) => {
    if (formData.vehicleId === id) {
      // If clicking the already selected vehicle, show all vehicles again
      setFormData(prev => ({ ...prev, vehicleId: "" }));
    } else {
      // Select the vehicle
      setFormData(prev => ({ ...prev, vehicleId: id }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      setIsSubmitted(true);
      if (!validate()) return;
      setStep(2);
      return;
    }

    if (step !== 2 || paymentType !== "enquiry") return;
    if (!hasCurrentRoute || !routeResult) {
      toast.error("A successful driving route is required before confirming the booking.");
      setStep(1);
      return;
    }

    setLoading(true);
    try {
      const submissionData = {
        ...formData,
        name: formData.name.trim(),
        phone: normalizePhoneNumber(formData.phone),
        whatsappNumber: normalizePhoneNumber(formData.phone),
        whatsappConsent: false,
        email: "",
        passengerCount: 1,
        instructions: "",
        tripType,
        pickupPlaceId: pickupPlace?.placeId,
        pickupLatitude: pickupPlace?.lat,
        pickupLongitude: pickupPlace?.lng,
        dropPlaceId: dropPlace?.placeId,
        dropLatitude: dropPlace?.lat,
        dropLongitude: dropPlace?.lng,
        vehicleName: selectedVehicle?.name || "",
        vehicleType: selectedVehicle?.type || "",
        vehiclePrice: ratePerKm,
        vehicleSeats: selectedVehicle?.seats || 0,
        destination: `Taxi from ${formData.pickupCity} to ${formData.dropCity}`,
        travelDate: formData.date,
        totalAmount: totalFare,
        distance,
        actualDistanceKm,
        durationSeconds: routeResult.durationSeconds,
        packageType: "taxi",
        paymentType: "enquiry",
        message: `Trip Type: ${tripType}, Time: ${formData.time}${tripType === "round-trip" ? `, Return Date: ${formData.returnDate}` : ""}`,
      };

      const res = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submissionData),
      });

      const data = await res.json();

      if (data.success) {
        setBookingId(data.data?._id || bookingId);
        toast.success("Taxi enquiry submitted successfully.");
        setStep(3);
      } else {
        throw new Error(data.message || "Failed to submit request");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const inputClasses = (name: string) => cn(
    "w-full bg-white border-2 rounded-xl h-12 pl-10 pr-4 outline-none transition-all text-gray-900 placeholder:text-gray-400 text-sm font-bold",
    errors[name] ? "border-red-400 bg-red-50/30" : "border-[#10b981] focus:border-[#059669] focus:ring-0"
  );
  
  const labelClasses = "block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1 ml-1";
  const errorTextClasses = "text-[10px] text-red-500 mt-1 ml-1 font-medium flex items-center gap-1";

  return (
    <div className={cn("bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-visible", className)}>
      {/* Heading - Explicitly ensured visibility */}
      <div className="p-5 border-b border-gray-100 bg-white rounded-t-2xl">
        <h3 className="text-center font-black text-gray-900 text-xl uppercase tracking-tight">
          Get Instant Quote
        </h3>
      </div>
      
      <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
        {step === 1 ? (
          <>
            {/* Trip Type Tabs */}
            <div className="flex bg-gray-50 p-1.5 rounded-2xl mb-4 border-2 border-gray-100">
              <button
                type="button"
                onClick={() => setTripType("one-way")}
                className={cn(
                  "flex-1 py-3.5 rounded-xl text-sm font-black transition-all uppercase tracking-tight",
                  tripType === "one-way" ? "bg-[#10b981] text-white shadow-md shadow-[#10b981]/20" : "text-gray-500 hover:text-gray-700"
                )}
              >
                One Way
              </button>
              <button
                type="button"
                onClick={() => setTripType("round-trip")}
                className={cn(
                  "flex-1 py-3.5 rounded-xl text-sm font-black transition-all uppercase tracking-tight",
                  tripType === "round-trip" ? "bg-[#10b981] text-white shadow-md shadow-[#10b981]/20" : "text-gray-500 hover:text-gray-700"
                )}
              >
                Round Trip
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative">
                <div className="flex items-center justify-between">
                  <label className={labelClasses}>Pickup City</label>
                  <button
                    type="button"
                    onClick={useCurrentLocation}
                    disabled={isLocating}
                    className="mb-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#0870b8] hover:text-[#065a94] disabled:opacity-50"
                  >
                    {isLocating ? <Loader2 size={12} className="animate-spin" /> : <LocateFixed size={12} />}
                    {isLocating ? "Finding..." : "Use my location"}
                  </button>
                </div>
                <div className="relative">
                  <MapPin size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.pickupCity ? "text-red-400" : "text-gray-400")} />
                  <input
                    name="pickupCity"
                    value={formData.pickupCity}
                    onChange={handleChange}
                    onFocus={() => setActiveLocation("pickup")}
                    onBlur={() => window.setTimeout(() => setActiveLocation((current) => current === "pickup" ? null : current), 120)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setActiveLocation(null);
                    }}
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls="pickup-location-suggestions"
                    aria-expanded={activeLocation === "pickup" && suggestions.length > 0}
                    placeholder="Pickup City"
                    className={inputClasses("pickupCity")}
                  />
                  {activeLocation === "pickup" && (suggestionsLoading || suggestions.length > 0 || mapsError) && (
                    <div
                      id="pickup-location-suggestions"
                      role="listbox"
                      className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-xl"
                    >
                      {suggestionsLoading && (
                        <div className="px-3 py-2 text-xs font-medium text-gray-500">Searching Indian locations...</div>
                      )}
                      {suggestions.map((prediction) => (
                        <button
                          key={prediction.placeId}
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectPlace("pickup", prediction)}
                          className="block w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-emerald-50"
                        >
                          {prediction.text.text}
                        </button>
                      ))}
                      {mapsError && (
                        <div className="px-3 py-2 text-xs font-medium text-red-600">{mapsError}</div>
                      )}
                    </div>
                  )}
                </div>
                {errors.pickupCity && <span className={errorTextClasses}>{errors.pickupCity}</span>}
              </div>
              <div className="relative">
                <label className={labelClasses}>Drop City</label>
                <div className="relative">
                  <MapPin size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.dropCity ? "text-red-400" : "text-gray-400")} />
                  <input
                    name="dropCity"
                    value={formData.dropCity}
                    onChange={handleChange}
                    onFocus={() => setActiveLocation("drop")}
                    onBlur={() => window.setTimeout(() => setActiveLocation((current) => current === "drop" ? null : current), 120)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setActiveLocation(null);
                    }}
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls="drop-location-suggestions"
                    aria-expanded={activeLocation === "drop" && suggestions.length > 0}
                    placeholder="Drop City"
                    className={inputClasses("dropCity")}
                  />
                  {activeLocation === "drop" && (suggestionsLoading || suggestions.length > 0 || mapsError) && (
                    <div
                      id="drop-location-suggestions"
                      role="listbox"
                      className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-xl"
                    >
                      {suggestionsLoading && (
                        <div className="px-3 py-2 text-xs font-medium text-gray-500">Searching Indian locations...</div>
                      )}
                      {suggestions.map((prediction) => (
                        <button
                          key={prediction.placeId}
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectPlace("drop", prediction)}
                          className="block w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-emerald-50"
                        >
                          {prediction.text.text}
                        </button>
                      ))}
                      {mapsError && (
                        <div className="px-3 py-2 text-xs font-medium text-red-600">{mapsError}</div>
                      )}
                    </div>
                  )}
                </div>
                {errors.dropCity && <span className={errorTextClasses}>{errors.dropCity}</span>}
              </div>
            </div>

            <div className="flex justify-end -mt-2">
              <button
                type="button"
                onClick={swapLocations}
                disabled={!pickupPlace || !dropPlace}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0870b8] hover:text-[#065a94] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowLeftRight size={13} />
                Swap locations
              </button>
            </div>

            <div aria-live="polite" className={cn(
              "rounded-xl border px-3 py-2 text-xs font-semibold",
              routeStatus === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-gray-100 bg-gray-50 text-gray-600"
            )}>
              {routeStatus === "loading" ? (
                <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Calculating Google driving route...</span>
              ) : hasCurrentRoute && routeResult ? (
                <span>Driving route: {actualDistanceKm.toFixed(1)} km · {formatDuration(routeResult.durationSeconds)} estimated</span>
              ) : routeStatus === "error" ? (
                <span className="flex items-center justify-between gap-2">
                  <span>{routeError || "Unable to calculate a driving route."}</span>
                  <button
                    type="button"
                    onClick={() => setRouteRetry((attempt) => attempt + 1)}
                    className="shrink-0 underline"
                  >
                    Retry
                  </button>
                </span>
              ) : errors.route ? (
                <span>{errors.route}</span>
              ) : (
                <span>Choose suggestions or enter pickup and destination addresses to calculate the route.</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative">
                <label className={labelClasses}>Your Name</label>
                <div className="relative">
                  <User size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.name ? "text-red-400" : "text-gray-400")} />
                  <input
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Your Name"
                    className={inputClasses("name")}
                  />
                </div>
                {errors.name && <span className={errorTextClasses}>{errors.name}</span>}
              </div>
              <div className="relative">
                <label className={labelClasses}>Phone Number</label>
                <div className="relative">
                  <Phone size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.phone ? "text-red-400" : "text-gray-400")} />
                  <input
                    name="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="+91 98765 43210"
                    className={inputClasses("phone")}
                  />
                </div>
                {errors.phone && <span className={errorTextClasses}>{errors.phone}</span>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className={labelClasses}>Date</label>
                <div className="relative">
                  <Calendar size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.date ? "text-red-400" : "text-gray-400")} />
                  <input
                    required
                    type="date"
                    name="date"
                    value={formData.date}
                    onChange={handleChange}
                    className={inputClasses("date")}
                  />
                  {errors.date && <span className={errorTextClasses}>{errors.date}</span>}
                </div>
              </div>
              <div className="space-y-1">
                <label className={labelClasses}>Time</label>
                <div className="relative">
                  <Clock size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.time ? "text-red-400" : "text-gray-400")} />
                  <input
                    required
                    type="time"
                    name="time"
                    value={formData.time}
                    onChange={handleChange}
                    className={inputClasses("time")}
                  />
                  {errors.time && <span className={errorTextClasses}>{errors.time}</span>}
                </div>
              </div>
            </div>

            {/* Return Date Field - Only for Round Trip */}
            <AnimatePresence initial={false}>
              {tripType === "round-trip" && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="overflow-hidden"
                >
                  <div className="pt-2">
                    <label className={labelClasses}>Return Date</label>
                    <div className="relative">
                      <Calendar size={16} className={cn("absolute left-3 top-1/2 -translate-y-1/2", errors.returnDate ? "text-red-400" : "text-gray-400")} />
                      <input
                        type="date"
                        name="returnDate"
                        value={formData.returnDate}
                        onChange={handleChange}
                        className={inputClasses("returnDate")}
                      />
                    </div>
                    {errors.returnDate && <span className={errorTextClasses}>{errors.returnDate}</span>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="relative">
              <div className="flex justify-between items-center mb-2 ml-1">
                <label className="block text-[12px] font-black text-gray-900 uppercase tracking-tight">Select Vehicle</label>
                {formData.vehicleId && (
                  <button 
                    type="button" 
                    onClick={() => setFormData(prev => ({ ...prev, vehicleId: "" }))}
                    className="text-[10px] font-black text-[#0870b8] uppercase tracking-widest hover:underline"
                  >
                    Change Vehicle
                  </button>
                )}
              </div>
              <div className={cn(
                "space-y-3 pr-1 custom-scrollbar bg-gray-50/50 p-3 rounded-2xl border-2 border-gray-100 transition-all duration-500",
                formData.vehicleId ? "max-h-[100px]" : "max-h-[320px] overflow-y-auto"
              )}>
                {vehicles.length > 0 ? (
                  vehicles
                    .filter(v => !formData.vehicleId || v._id === formData.vehicleId)
                    .map((v) => (
                    <button
                      key={v._id}
                  type="button"
                  onClick={() => handleVehicleSelect(v._id)}
                  className={cn(
                        "w-full flex items-center justify-between p-3 rounded-xl border-2 transition-all duration-300 group relative overflow-hidden",
                        formData.vehicleId === v._id 
                          ? "bg-white border-[#10b981] shadow-lg shadow-[#10b981]/10" 
                          : "bg-white border-transparent hover:border-gray-200"
                      )}
                    >
                      <div className="flex items-center gap-4 relative z-10">
                        <div className="w-16 h-12 relative rounded-lg overflow-hidden bg-gray-100 border border-gray-100 flex-shrink-0">
                          <SafeImage
                            src={v.thumbnail || "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?q=80&w=2070&auto=format&fit=crop"}
                            alt={v.name}
                            fill
                            className="object-contain p-1"
                          />
                        </div>
                        <div className="text-left">
                          <p className="font-black text-gray-900 text-sm leading-tight">{v.name}</p>
                          <div className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-[8px] font-black text-blue-600 uppercase tracking-widest mt-1 border border-blue-100">
                            {hasCurrentRoute ? `${distance} KM Billable` : "Route required"}
                          </div>
                        </div>
                      </div>

                      <div className={cn(
                        "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all relative z-10 shadow-sm",
                        formData.vehicleId === v._id 
                          ? "bg-[#10b981] text-white" 
                          : "bg-[#0870b8] text-white hover:bg-[#065a94]"
                      )}>
                        {hasCurrentRoute
                          ? `₹${(Math.round(distance * normalizeConfiguredAmount(v.oneWayPrice)) + normalizeConfiguredAmount(v.oneWayBeta)).toLocaleString()}`
                          : "Route required"}
                      </div>
                      
                      {formData.vehicleId === v._id && (
                        <motion.div 
                          layoutId="selected-bg"
                          className="absolute inset-0 bg-emerald-50/30 -z-0"
                        />
                      )}
                    </button>
                  ))
                ) : (
                  <div className="text-center py-4 text-gray-400 font-bold text-xs uppercase tracking-widest">
                    No vehicles available
                  </div>
                )}
              </div>
              {errors.vehicleId && <span className={errorTextClasses}>{errors.vehicleId}</span>}
            </div>

            <button
              disabled={loading}
              type="submit"
              className="w-full bg-[#10b981] hover:bg-[#059669] text-white font-black py-5 rounded-2xl transition-all shadow-xl shadow-[#10b981]/20 active:scale-[0.98] disabled:opacity-70 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>Processing...</span>
                </>
              ) : (
                <span>Next: Summary</span>
              )}
            </button>
          </>
        ) : step === 2 ? (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="max-w-2xl mx-auto w-full"
          >
            <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                <h4 className="text-base sm:text-lg font-black text-gray-900">Booking Summary</h4>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {tripType === "one-way" ? "One Way" : "Round Trip"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Name</p>
                  <p className="text-gray-900 font-bold truncate">{formData.name}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Phone</p>
                  <p className="text-gray-900 font-bold">{formData.phone}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Pickup</p>
                  <p className="text-gray-900 font-bold leading-snug">{formData.pickupCity}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Drop</p>
                  <p className="text-gray-900 font-bold leading-snug">{formData.dropCity}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Vehicle</p>
                  <p className="text-gray-900 font-bold">{vehicles.find(v => v._id === formData.vehicleId)?.name}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-bold uppercase tracking-wider text-[10px]">Pickup Date & Time</p>
                  <p className="text-gray-900 font-bold">{formData.date} at {formData.time}</p>
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <h5 className="text-xs font-black uppercase tracking-wider text-gray-800">Fare Breakdown</h5>
                  <p className="text-[11px] font-semibold text-gray-600">
                    Route: {actualDistanceKm.toFixed(1)} km · {routeResult ? formatDuration(routeResult.durationSeconds) : ""} (Billable: {distance} km · Min 130 km)
                  </p>
                </div>
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="px-3 py-1.5">Description</th>
                        <th className="px-3 py-1.5 text-center">Details</th>
                        <th className="px-3 py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-semibold text-gray-700">
                      <tr>
                        <td className="px-3 py-2">Distance Charge</td>
                        <td className="px-3 py-2 text-center">{distance} km × ₹{ratePerKm}</td>
                        <td className="px-3 py-2 text-right">₹{distanceCharge}</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2">Driver Allowance (one-time)</td>
                        <td className="px-3 py-2 text-center">Flat</td>
                        <td className="px-3 py-2 text-right">₹{oneTimeAllowance}</td>
                      </tr>
                    </tbody>
                    <tfoot className="bg-gray-50 border-t border-gray-200">
                      <tr className="text-xs sm:text-sm font-black text-gray-900">
                        <td colSpan={2} className="px-3 py-2 uppercase tracking-wider">Total Trip Price</td>
                        <td className="px-3 py-2 text-right">₹{totalFare}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <PaymentSection
                paymentType={paymentType}
                setPaymentType={setPaymentType}
                totalAmount={totalFare}
                disabled={checkoutStarted}
              />

              {paymentType !== "enquiry" && (
                <div className="space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs leading-snug text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(event) => setTermsAccepted(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#10b981] shrink-0"
                    />
                    <span>I have reviewed my journey and fare details and agree to proceed with secure Razorpay payment.</span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs leading-snug text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={whatsappConsent}
                      onChange={(event) => setWhatsappConsent(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#10b981] shrink-0"
                    />
                    <span>I agree to receive WhatsApp payment updates at my booking mobile number.</span>
                  </label>
                  <PaymentButton
                    booking={{
                      name: formData.name,
                      phone: normalizePhoneNumber(formData.phone),
                      whatsappNumber: normalizePhoneNumber(formData.phone),
                      whatsappConsent,
                      email: "",
                      pickupCity: formData.pickupCity,
                      dropCity: formData.dropCity,
                      pickupPlaceId: pickupPlace?.placeId || null,
                      pickupLatitude: pickupPlace?.lat ?? null,
                      pickupLongitude: pickupPlace?.lng ?? null,
                      dropPlaceId: dropPlace?.placeId || null,
                      dropLatitude: dropPlace?.lat ?? null,
                      dropLongitude: dropPlace?.lng ?? null,
                      date: formData.date,
                      time: formData.time,
                      tripType,
                      returnDate: formData.returnDate,
                      passengerCount: 1,
                      vehicleId: formData.vehicleId,
                      instructions: "",
                    }}
                    paymentType={paymentType}
                    paymentPageFlow
                    termsAccepted={termsAccepted}
                    onBookingCreated={() => setCheckoutStarted(true)}
                  />
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={checkoutStarted}
                  onClick={() => setStep(1)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-bold text-xs uppercase tracking-wider hover:bg-gray-50 transition-all disabled:opacity-50"
                >
                  Back
                </button>
                {paymentType === "enquiry" && (
                  <button
                    disabled={loading}
                    type="submit"
                    className="flex-[2] bg-[#10b981] hover:bg-[#059669] text-white font-black py-2.5 rounded-xl transition-all shadow-md shadow-[#10b981]/20 active:scale-[0.98] disabled:opacity-70 flex items-center justify-center gap-2 uppercase tracking-wider text-xs"
                  >
                    {loading ? <Loader2 className="animate-spin" size={16} /> : "Submit Taxi Enquiry"}
                  </button>
                )}
              </div>

              <div className="bg-amber-50/80 border border-amber-200/80 px-3 py-2 rounded-xl text-[11px] text-amber-900 leading-snug">
                <span className="font-bold">Note:</span> Minimum billing distance is 130 km. Tolls, permits, parking, waiting &amp; unconfigured actual charges are extra. Please confirm cancellation &amp; refund terms with our team before paying.
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-emerald-50/50 border-2 border-[#059669] rounded-[2rem] p-8 space-y-6"
          >
            <div className="flex items-center gap-3 text-[#047857] mb-6">
              <div className="w-10 h-10 rounded-full bg-[#047857] text-white flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 200, delay: 0.2 }}
                >
                  <AlertCircle size={24} className="rotate-180" />
                </motion.div>
              </div>
              <h4 className="text-2xl font-black uppercase tracking-tight">Taxi Enquiry Received</h4>
            </div>

            <div className="space-y-4 text-sm font-medium text-gray-700">
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Booking Id</span>
                <span className="font-black text-gray-900">{bookingId}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Trip Type</span>
                <span className="font-black text-gray-900">{tripType === "one-way" ? "One Way" : "Round Trip"}</span>
              </div>
              <div className="flex flex-col gap-1 py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Pickup</span>
                <span className="font-black text-gray-900 leading-tight">{formData.pickupCity}</span>
              </div>
              <div className="flex flex-col gap-1 py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Drop</span>
                <span className="font-black text-gray-900 leading-tight">{formData.dropCity}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Phone</span>
                <span className="font-black text-gray-900">{formData.phone}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Name</span>
                <span className="font-black text-gray-900">{formData.name}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Pickup Date</span>
                <span className="font-black text-gray-900">{formData.date}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Pickup Time</span>
                <span className="font-black text-gray-900">{formData.time}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Vehicle</span>
                <span className="font-black text-gray-900">{vehicles.find(v => v._id === formData.vehicleId)?.name}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Billable Distance</span>
                <span className="font-black text-gray-900">{distance} Km</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-emerald-200">
                <span className="text-gray-600 font-bold uppercase tracking-wide text-[11px]">Google Driving Route</span>
                <span className="font-black text-gray-900">{actualDistanceKm.toFixed(1)} Km · {routeResult ? formatDuration(routeResult.durationSeconds) : ""}</span>
              </div>
              <div className="flex justify-between items-center pt-2">
                <span className="text-[#047857] font-black uppercase tracking-widest text-[12px]">Estimated Fare</span>
                <span className="text-xl font-black text-[#047857]">
                  ₹{totalFare}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={resetForm}
              className="w-full mt-6 bg-[#047857] hover:bg-[#065f46] text-white font-black py-4 rounded-2xl transition-all shadow-xl shadow-[#047857]/20 active:scale-[0.98] uppercase tracking-widest text-sm"
            >
              Back To Home
            </button>
          </motion.div>
        )}
      </form>
    </div>
  );
};

export default TaxiQuoteForm;

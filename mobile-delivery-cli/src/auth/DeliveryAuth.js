import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { Bike, Camera, Clock3, FileText, Mail, Phone, ShieldAlert, ShieldCheck, User } from "lucide-react-native";
import { Image } from "../components/Img";
import { deliveryApi } from "../api/deliveryApi";
import { apiErrorMessage } from "../api/client";
import { useAuth } from "./AuthContext";
import AuthShell from "./AuthShell";
import DocBox from "../components/DocBox";
import OtpBoxes from "../components/OtpBoxes";
import { Button, FieldError, FieldOk, Label, SelectField, Sheet, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { fileField, pickImages, takePhoto } from "../utils/pickImages";
import { toast } from "../utils/toast";

// Live input checks (same rules as the web DeliveryAuth.jsx)
const isValidName = (val) => /^[a-zA-Z\s]{2,50}$/.test((val || "").trim());
const isValidPhone = (val) => /^[6-9]\d{9}$/.test((val || "").trim()) || /^\d{10}$/.test((val || "").trim());
const isValidEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((val || "").trim());
const isValidVehicleNumber = (val) => /^[A-Z]{2}[ -]?[0-9]{1,2}(?:[ -]?[A-Z]{1,3})?[ -]?[0-9]{1,4}$/.test((val || "").trim().toUpperCase());
const isValidDL = (val) => /^[A-Z]{2}[- ]?[0-9]{13}$/.test((val || "").trim().toUpperCase());
const isValidAadhar = (val) => /^\d{12}$/.test((val || "").trim());
const isValidPan = (val) => /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test((val || "").trim().toUpperCase());
const isValidAccountHolder = (val) => /^[a-zA-Z]+(?:\s+[a-zA-Z]+)+$/.test((val || "").trim());
const isValidAccountNumber = (val) => /^\d{9,18}$/.test((val || "").trim());
const isValidIfsc = (val) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test((val || "").trim().toUpperCase());

const VEHICLE_TYPES = [
  { value: "bike", label: "Bike" },
  { value: "scooter", label: "Scooter" },
  { value: "cycle", label: "Cycle" },
];

const EMPTY_OTP = ["", "", "", ""];

// Port of delivery/pages/DeliveryAuth.jsx: login by phone OTP, or a 4-step registration, then the OTP step.
export default function DeliveryAuth() {
  const router = useRouter();
  const { login } = useAuth();

  const [mode, setMode] = useState("login"); // login | signup
  const [step, setStep] = useState("form"); // form | otp | status
  // After "Register", or when a login is refused: the admin has not approved yet / has rejected the application.
  const [review, setReview] = useState({ status: "pending", message: "" });
  const [signupStep, setSignupStep] = useState(1);
  const [touched, setTouched] = useState({});
  const touch = (name) => setTouched((p) => ({ ...p, [name]: true }));

  const [loginPhone, setLoginPhone] = useState("");
  const [f, setF] = useState({
    name: "",
    phone: "",
    email: "",
    vehicle: "bike",
    vehicleNumber: "",
    dl: "",
    aadhar: "",
    pan: "",
    accountHolder: "",
    accountNumber: "",
    ifsc: "",
  });
  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }));
    touch(k);
  };
  const [signupAgreed, setSignupAgreed] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [profileImage, setProfileImage] = useState(null);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [aadharFile, setAadharFile] = useState(null);
  const [panFile, setPanFile] = useState(null);
  const [dlFile, setDlFile] = useState(null);

  const [otp, setOtp] = useState(EMPTY_OTP);
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(30);
  const busy = useRef(false);

  useEffect(() => {
    if (step !== "otp" || timer <= 0) return undefined;
    const t = setInterval(() => setTimer((p) => p - 1), 1000);
    return () => clearInterval(t);
  }, [step, timer]);

  const state = (name, value, ok) => (!touched[name] || !value ? undefined : ok ? "ok" : "bad");

  const sendOtp = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      if (mode === "login") {
        if (!loginPhone || loginPhone.length < 10) {
          toast.error("Please enter a valid 10-digit phone number");
          return;
        }
        const res = await deliveryApi.sendLoginOtp({ phone: loginPhone });
        toast.success(res.data?.message || "OTP sent!");
      } else {
        if (!f.name.trim()) {
          toast.error("Please enter your name");
          return;
        }
        if (!f.phone || f.phone.length < 10) {
          toast.error("Please enter a valid 10-digit phone number");
          return;
        }
        if (!profileImage) {
          toast.error("Please upload your profile photo");
          return;
        }
        const fd = new FormData();
        fd.append("name", f.name.trim());
        fd.append("phone", f.phone);
        fd.append("vehicleType", f.vehicle);
        fd.append("email", f.email);
        fd.append("vehicleNumber", f.vehicleNumber);
        fd.append("drivingLicenseNumber", f.dl);
        fd.append("accountHolder", f.accountHolder);
        fd.append("accountNumber", f.accountNumber);
        fd.append("ifsc", f.ifsc);
        fd.append("profileImage", fileField(profileImage));
        if (aadharFile) fd.append("aadhar", fileField(aadharFile));
        if (panFile) fd.append("pan", fileField(panFile));
        if (dlFile) fd.append("dl", fileField(dlFile));
        // The application goes to the admin. No code is sent and nobody is logged in until the admin approves.
        await deliveryApi.sendSignupOtp(fd);
        setReview({ status: "pending", message: "" });
        setStep("status");
        return;
      }
      setOtp(EMPTY_OTP);
      setTimer(30);
      setStep("otp");
    } catch (error) {
      const applicationStatus = error?.response?.data?.result?.applicationStatus;
      if (mode === "login" && error?.response?.status === 403 && (applicationStatus === "pending" || applicationStatus === "rejected")) {
        setReview({ status: applicationStatus, message: error.response.data?.message || "" });
        setStep("status");
      } else {
        toast.error(apiErrorMessage(error, "Failed to send OTP"));
      }
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.some((d) => d === "") || !agreed || busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const phone = mode === "login" ? loginPhone : f.phone;
      const response = await deliveryApi.verifyOtp({ phone, otp: otp.join("") });
      const { token, delivery } = response.data.result;
      await login({ token, delivery });
      toast.success("Welcome! Redirecting to dashboard...");
      router.replace("/");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Invalid OTP"));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setStep("form");
    setOtp(EMPTY_OTP);
    setLoginPhone("");
    setSignupStep(1);
    setF({ name: "", phone: "", email: "", vehicle: "bike", vehicleNumber: "", dl: "", aadhar: "", pan: "", accountHolder: "", accountNumber: "", ifsc: "" });
    setTouched({});
    setAadharFile(null);
    setPanFile(null);
    setDlFile(null);
    setAgreed(false);
    setSignupAgreed(false);
    setProfileImage(null);
  };

  const backToLogin = () => {
    switchMode("login");
  };

  const photoFromCamera = async () => {
    setPhotoSheet(false);
    try {
      const p = await takePhoto();
      if (p) setProfileImage(p);
    } catch (e) {
      toast.error(e.code === "camera-denied" ? "Camera permission is needed to take a photo." : "The photo is too big.");
    }
  };
  const photoFromGallery = async () => {
    setPhotoSheet(false);
    const list = await pickImages({ limit: 1 });
    if (list.tooBig?.length) toast.error("The photo is too big.");
    if (list[0]) setProfileImage(list[0]);
  };

  const terms = (
    <Pressable onPress={() => setSignupAgreed((v) => !v)} style={s.terms} accessibilityRole="checkbox" accessibilityState={{ checked: signupAgreed }}>
      <View style={[s.check, signupAgreed && s.checkOn]}>{signupAgreed ? <Text style={s.tick}>✓</Text> : null}</View>
      <Text style={s.termsText}>
        I agree to the{" "}
        <Text style={s.link} onPress={() => router.push("/terms")}>
          Terms of Service
        </Text>{" "}
        &amp;{" "}
        <Text style={s.link} onPress={() => router.push("/privacy")}>
          Privacy Policy
        </Text>
        .
      </Text>
    </Pressable>
  );

  const toStep2 = () => {
    if (!signupAgreed) return toast.error("Please read and agree to the Terms and Privacy Policy to proceed");
    ["name", "phone", "email"].forEach(touch);
    if (!f.name || !f.phone || !f.email || !profileImage) return toast.error("Please fill all personal information fields and upload photo");
    if (!isValidName(f.name)) return toast.error("Please enter a valid full name (letters only, min 2 chars)");
    if (!isValidPhone(f.phone)) return toast.error("Please enter a valid 10-digit phone number");
    if (!isValidEmail(f.email)) return toast.error("Please enter a valid email address");
    setSignupStep(2);
  };
  const toStep3 = () => {
    if (!signupAgreed) return toast.error("Please read and agree to the Terms and Privacy Policy to proceed");
    if (f.vehicle !== "cycle") {
      touch("vehicleNumber");
      touch("dl");
      if (!f.vehicleNumber) return toast.error("Please enter your vehicle plate number");
      if (!isValidVehicleNumber(f.vehicleNumber)) return toast.error("Please enter a valid vehicle plate number");
      if (!f.dl) return toast.error("Please enter your driving license number");
      if (!isValidDL(f.dl)) return toast.error("Please enter a valid driving license number");
    }
    setSignupStep(3);
  };
  const toStep4 = () => {
    ["aadhar", "pan", "accountHolder", "accountNumber", "ifsc"].forEach(touch);
    if (!f.aadhar || !f.pan || !f.accountHolder || !f.accountNumber || !f.ifsc) return toast.error("Please fill all bank and identification fields");
    if (!isValidAadhar(f.aadhar)) return toast.error("Aadhar number must be 12 digits");
    if (!isValidPan(f.pan)) return toast.error("Please enter a valid 10-character PAN card number (e.g. ABCDE1234F)");
    if (!isValidAccountHolder(f.accountHolder)) return toast.error("Please enter both First and Last name as per bank records");
    if (!isValidAccountNumber(f.accountNumber)) return toast.error("Account number must be between 9 and 18 digits");
    if (!isValidIfsc(f.ifsc)) return toast.error("Please enter a valid 11-character IFSC code (e.g. HDFC0001234)");
    setSignupStep(4);
  };

  const rejected = review.status === "rejected";
  const title = step === "status" ? (rejected ? "Application Rejected" : "Waiting for Approval") : step === "form" ? (mode === "login" ? "Welcome Back" : `Delivery Partner Registration (${signupStep}/4)`) : "Verify Security Code";
  const subtitle = step === "status" ? (rejected ? "Admin has rejected your application." : "Your application has been submitted.") : step === "form" ? (mode === "login" ? "Login to access your orders & deliveries" : `Step ${signupStep} of 4`) : `Sent code to +91 ${mode === "login" ? loginPhone : f.phone}`;

  const footer =
    step === "form" ? (
      <Text style={s.footText}>
        {mode === "login" ? "Don't have a partner account? " : "Already registered? "}
        <Text style={s.link} onPress={() => switchMode(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "Register" : "Login"}
        </Text>
      </Text>
    ) : null;

  const nameMsg = touched.name && f.name ? (isValidName(f.name) ? <FieldOk message="Valid Full Name" /> : <FieldError message="Name must be at least 2 letters (alphabets only)" />) : null;
  const phoneMsg = (key, val) =>
    touched[key] && val ? (isValidPhone(val) ? <FieldOk message="Standard 10-digit Mobile Number" /> : <FieldError message={`Enter a valid 10-digit mobile number (${val.length}/10)`} />) : null;

  return (
    <AuthShell title={title} subtitle={subtitle} footer={footer}>
      {step === "status" ? (
        <View style={{ gap: 20 }}>
          <View style={[s.reviewBox, rejected ? s.reviewBad : s.reviewWait]}>
            {rejected ? <ShieldAlert size={28} color="#E11D48" /> : <Clock3 size={28} color="#D97706" />}
            <Text style={[s.reviewTitle, { color: rejected ? "#9F1239" : "#92400E" }]}>{rejected ? "Admin has rejected your application." : "Your application is waiting for admin approval."}</Text>
            <Text style={s.reviewText}>
              {rejected
                ? review.message || "Please contact support. You cannot log in with this number."
                : "Our team will check your documents. You can log in with your phone number only after the admin approves it. Please try again later."}
            </Text>
          </View>
          <Button title="Back to Login" onPress={backToLogin} />
        </View>
      ) : step === "otp" ? (
        <View style={{ gap: 20 }}>
          <View style={{ gap: 8, alignItems: "center" }}>
            <Text style={s.label}>Enter Security Code</Text>
            <OtpBoxes value={otp} onChange={setOtp} autoFocus />
          </View>
          <View style={{ alignItems: "center" }}>
            {timer > 0 ? (
              <Text style={s.timer}>
                Resend code in <Text style={{ fontFamily: fonts.bold, color: colors.brand600 }}>{timer}s</Text>
              </Text>
            ) : (
              <Text style={s.resend} onPress={sendOtp}>
                Resend OTP
              </Text>
            )}
          </View>
          <Pressable onPress={() => setAgreed((v) => !v)} style={s.terms} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }}>
            <View style={[s.check, agreed && s.checkOn]}>{agreed ? <Text style={s.tick}>✓</Text> : null}</View>
            <Text style={s.termsText}>
              I confirm my phone number is correct and I agree to the{" "}
              <Text style={s.link} onPress={() => router.push("/terms")}>
                Terms of Service
              </Text>{" "}
              &amp;{" "}
              <Text style={s.link} onPress={() => router.push("/privacy")}>
                Privacy Policy
              </Text>
              .
            </Text>
          </Pressable>
          <Button title="Verify & Login" onPress={verifyOtp} loading={loading} disabled={!agreed || otp.some((d) => !d)} />
          <Text
            style={s.back}
            onPress={() => {
              setStep("form");
              setOtp(EMPTY_OTP);
            }}
          >
            ‹ Edit Phone Number
          </Text>
        </View>
      ) : mode === "login" ? (
        <View style={{ gap: 16 }}>
          <View style={{ gap: 6 }}>
            <Label>Phone Number</Label>
            <TextField
              icon={Phone}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="Enter Phone Number"
              value={loginPhone}
              onChangeText={(v) => {
                setLoginPhone(v.replace(/\D/g, "").slice(0, 10));
                touch("loginPhone");
              }}
              onBlur={() => touch("loginPhone")}
              state={state("loginPhone", loginPhone, isValidPhone(loginPhone))}
            />
            {phoneMsg("loginPhone", loginPhone)}
          </View>
          <Button title="Login Now" onPress={sendOtp} loading={loading} />
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {signupStep === 1 ? (
            <>
              <View style={{ alignItems: "center", gap: 10 }}>
                <Text style={[s.label, { alignSelf: "flex-start" }]}>Profile Photo</Text>
                <Pressable onPress={() => setPhotoSheet(true)} accessibilityLabel="Add profile photo">
                  <View style={s.photo}>
                    {profileImage ? <Image source={{ uri: profileImage.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <User size={40} color={colors.brand200} />}
                  </View>
                  <View style={s.cam}>
                    <Camera size={16} color={colors.white} />
                  </View>
                </Pressable>
                <Text style={s.photoHint}>Upload a clear photo of your face</Text>
              </View>
              <View style={{ gap: 6 }}>
                <Label>Full Name</Label>
                <TextField icon={User} placeholder="Enter Full Name" value={f.name} onChangeText={(v) => set("name", v.replace(/[^a-zA-Z\s]/g, ""))} onBlur={() => touch("name")} state={state("name", f.name, isValidName(f.name))} />
                {nameMsg}
              </View>
              <View style={{ gap: 6 }}>
                <Label>Phone Number</Label>
                <TextField icon={Phone} keyboardType="phone-pad" maxLength={10} placeholder="Enter Phone Number" value={f.phone} onChangeText={(v) => set("phone", v.replace(/\D/g, "").slice(0, 10))} onBlur={() => touch("phone")} state={state("phone", f.phone, isValidPhone(f.phone))} />
                {phoneMsg("phone", f.phone)}
              </View>
              <View style={{ gap: 6 }}>
                <Label>Email Address</Label>
                <TextField icon={Mail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="Enter Email Address" value={f.email} onChangeText={(v) => set("email", v.replace(/\s+/g, "").toLowerCase())} onBlur={() => touch("email")} state={state("email", f.email, isValidEmail(f.email))} />
                {touched.email && f.email ? isValidEmail(f.email) ? <FieldOk message="Standard Email format" /> : <FieldError message="Enter a valid email (e.g. name@domain.com)" /> : null}
              </View>
              {terms}
              <Button title="Next Step" onPress={toStep2} />
            </>
          ) : null}

          {signupStep === 2 ? (
            <>
              <View style={{ gap: 6 }}>
                <Label>Vehicle Type</Label>
                <SelectField icon={Bike} value={f.vehicle} options={VEHICLE_TYPES} onChange={(v) => set("vehicle", v)} label="Vehicle Type" />
              </View>
              {f.vehicle !== "cycle" ? (
                <>
                  <View style={{ gap: 6 }}>
                    <Label>Vehicle Plate Number</Label>
                    <TextField icon={ShieldCheck} autoCapitalize="characters" autoCorrect={false} placeholder="Enter Vehicle Plate Number" value={f.vehicleNumber} onChangeText={(v) => set("vehicleNumber", v.toUpperCase().replace(/[^A-Z0-9\s]/g, ""))} onBlur={() => touch("vehicleNumber")} state={state("vehicleNumber", f.vehicleNumber, isValidVehicleNumber(f.vehicleNumber))} />
                    {touched.vehicleNumber && f.vehicleNumber ? isValidVehicleNumber(f.vehicleNumber) ? <FieldOk message="Standard Vehicle Plate format" /> : <FieldError message="Enter valid vehicle plate number (e.g. KA05MN8921)" /> : null}
                  </View>
                  <View style={{ gap: 6 }}>
                    <Label>Driving License Number</Label>
                    <TextField icon={FileText} autoCapitalize="characters" autoCorrect={false} placeholder="Enter Driving License Number" value={f.dl} onChangeText={(v) => set("dl", v.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} onBlur={() => touch("dl")} state={state("dl", f.dl, isValidDL(f.dl))} />
                    {touched.dl && f.dl ? isValidDL(f.dl) ? <FieldOk message="Standard Driving License format" /> : <FieldError message="Enter valid DL number (e.g. RJ1420110012345)" /> : null}
                  </View>
                </>
              ) : null}
              {terms}
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Button title="Back" variant="soft" style={{ flex: 1 }} onPress={() => setSignupStep(1)} />
                <Button title="Next Step" style={{ flex: 2 }} onPress={toStep3} />
              </View>
            </>
          ) : null}

          {signupStep === 3 ? (
            <>
              <View style={{ gap: 6 }}>
                <Label>Aadhar Number</Label>
                <TextField keyboardType="number-pad" maxLength={12} placeholder="Enter 12-Digit Aadhar Number" value={f.aadhar} onChangeText={(v) => set("aadhar", v.replace(/\D/g, "").slice(0, 12))} onBlur={() => touch("aadhar")} state={state("aadhar", f.aadhar, isValidAadhar(f.aadhar))} />
                {touched.aadhar && f.aadhar ? isValidAadhar(f.aadhar) ? <FieldOk message="Standard 12-digit Aadhar Number" /> : <FieldError message={`Aadhar must be 12 digits (${f.aadhar.length}/12)`} /> : null}
              </View>
              <View style={{ gap: 6 }}>
                <Label>PAN Card Number</Label>
                <TextField autoCapitalize="characters" autoCorrect={false} maxLength={10} placeholder="Enter 10-Character PAN Number" value={f.pan} onChangeText={(v) => set("pan", v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} onBlur={() => touch("pan")} state={state("pan", f.pan, isValidPan(f.pan))} />
                {touched.pan && f.pan ? isValidPan(f.pan) ? <FieldOk message="Standard PAN Card format" /> : <FieldError message={`Enter valid PAN (5 letters + 4 numbers + 1 letter, e.g. ABCDE1234F) (${f.pan.length}/10)`} /> : null}
              </View>
              <View style={{ gap: 6 }}>
                <Label>Account Holder Name</Label>
                <TextField autoCapitalize="characters" autoCorrect={false} placeholder="Enter Account Holder Name" value={f.accountHolder} onChangeText={(v) => set("accountHolder", v.toUpperCase().replace(/[^A-Z\s]/g, ""))} onBlur={() => touch("accountHolder")} state={state("accountHolder", f.accountHolder, isValidAccountHolder(f.accountHolder))} />
                {touched.accountHolder && f.accountHolder ? isValidAccountHolder(f.accountHolder) ? <FieldOk message="Valid Account Holder Name" /> : <FieldError message="Name as per bank records (First & Last Name required)" /> : null}
              </View>
              <View style={{ gap: 6 }}>
                <Label>Account Number</Label>
                <TextField keyboardType="number-pad" maxLength={18} placeholder="Enter Bank Account Number" value={f.accountNumber} onChangeText={(v) => set("accountNumber", v.replace(/\D/g, "").slice(0, 18))} onBlur={() => touch("accountNumber")} state={state("accountNumber", f.accountNumber, isValidAccountNumber(f.accountNumber))} />
                {touched.accountNumber && f.accountNumber ? isValidAccountNumber(f.accountNumber) ? <FieldOk message="Valid Bank Account Number format" /> : <FieldError message="Account number must be between 9 and 18 digits" /> : null}
              </View>
              <View style={{ gap: 6 }}>
                <Label>IFSC Code</Label>
                <TextField autoCapitalize="characters" autoCorrect={false} maxLength={11} placeholder="Enter IFSC Code" value={f.ifsc} onChangeText={(v) => set("ifsc", v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))} onBlur={() => touch("ifsc")} state={state("ifsc", f.ifsc, isValidIfsc(f.ifsc))} />
                {touched.ifsc && f.ifsc ? isValidIfsc(f.ifsc) ? <FieldOk message="Standard 11-character IFSC Code" /> : <FieldError message={`Enter valid IFSC (e.g. HDFC0001234 - 5th digit must be 0) (${f.ifsc.length}/11)`} /> : null}
              </View>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Button title="Back" variant="soft" style={{ flex: 1 }} onPress={() => setSignupStep(2)} />
                <Button title="Next Step" style={{ flex: 2 }} onPress={toStep4} />
              </View>
            </>
          ) : null}

          {signupStep === 4 ? (
            <>
              <DocBox label="Aadhar Card (Front/Back)" required imageOnly hint="Tap to upload document" file={aadharFile} onPick={setAadharFile} />
              <DocBox label="PAN Card" required imageOnly hint="Tap to upload document" file={panFile} onPick={setPanFile} />
              {f.vehicle !== "cycle" ? <DocBox label="Driving License" required imageOnly hint="Tap to upload document" file={dlFile} onPick={setDlFile} /> : null}
              <Text style={s.verifyNote}>Documents will be verified by our team after submission.</Text>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Button title="Back" variant="soft" style={{ flex: 1 }} onPress={() => setSignupStep(3)} />
                <Button title="Register" style={{ flex: 2 }} onPress={sendOtp} loading={loading} disabled={(f.vehicle !== "cycle" && !dlFile) || !panFile || !aadharFile} />
              </View>
            </>
          ) : null}
        </View>
      )}

      <Sheet visible={photoSheet} onClose={() => setPhotoSheet(false)} title="Profile Photo">
        <View style={{ padding: 16, paddingTop: 0, gap: 8 }}>
          <Pressable onPress={photoFromCamera} style={s.opt}>
            <Camera size={20} color={colors.primary} />
            <Text style={s.optText}>Take a photo</Text>
          </Pressable>
          <Pressable onPress={photoFromGallery} style={s.opt}>
            <User size={20} color={colors.primary} />
            <Text style={s.optText}>Choose from gallery</Text>
          </Pressable>
        </View>
      </Sheet>
    </AuthShell>
  );
}

const s = StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  link: { fontFamily: fonts.bold, color: colors.primary },
  footText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500 },
  terms: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.slate50, borderRadius: radius.xl, padding: 16, borderWidth: 1, borderColor: colors.slate200 },
  check: { height: 18, width: 18, marginTop: 1, borderRadius: 4, borderWidth: 2, borderColor: colors.slate300, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: colors.white, fontSize: 11, fontFamily: fonts.black, lineHeight: 14 },
  termsText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.slate500 },
  photo: { width: 96, height: 96, borderRadius: 24, backgroundColor: colors.brand50, borderWidth: 2, borderStyle: "dashed", borderColor: colors.brand200, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  cam: { position: "absolute", right: -8, bottom: -8, padding: 10, backgroundColor: "#000", borderRadius: 16 },
  photoHint: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 },
  timer: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate400 },
  resend: { fontFamily: fonts.black, fontSize: 14, color: colors.brand600, textTransform: "uppercase" },
  back: { textAlign: "center", fontFamily: fonts.bold, fontSize: 14, color: colors.slate400, paddingVertical: 6 },
  verifyNote: { fontFamily: fonts.regular, fontSize: 10, fontStyle: "italic", color: colors.slate400, paddingHorizontal: 4 },
  reviewBox: { borderRadius: radius.xl, borderWidth: 1, padding: 20, gap: 10, alignItems: "center" },
  reviewWait: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  reviewBad: { backgroundColor: "#FFF1F2", borderColor: "#FECDD3" },
  reviewTitle: { fontFamily: fonts.bold, fontSize: 16, textAlign: "center" },
  reviewText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.slate600, textAlign: "center" },
  opt: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: radius.lg, backgroundColor: colors.slate50 },
  optText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 },
});

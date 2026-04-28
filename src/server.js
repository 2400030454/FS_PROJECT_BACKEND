import crypto from "node:crypto";
import http from "node:http";
import { readStore, updateStore } from "./lib/store.js";

const PORT = Number(process.env.PORT || 4000);
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const ADMIN_INVITE_CODE = "ADMIN2025";

const json = (res, statusCode, payload) => {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS"
  });
  res.end(JSON.stringify(payload));
};

const notFound = res => json(res, 404, { message: "Route not found." });
const badRequest = (res, message, errors) => json(res, 400, { message, errors });
const forbidden = (res, message = "Forbidden.") => json(res, 403, { message });
const unauthorized = (res, message = "Unauthorized.") => json(res, 401, { message });

const sanitizeUser = user => {
  const { passwordHash, ...safeUser } = user;
  return safeUser;
};

const hashValue = value => crypto.createHash("sha256").update(value).digest("hex");
const formatJoined = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const normalizeEmail = value => value.trim().toLowerCase();
const randomToken = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isPhone = value => /^[+\d][\d\s()-]{7,}$/.test(value.trim());
const isGmail = value => /^[A-Za-z0-9._%+-]+@gmail\.com$/i.test(value.trim());

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", chunk => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("Payload too large."));
      }
    });
    req.on("end", () => {
      if (!data) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function cleanExpiredSessions(state) {
  const now = Date.now();
  state.sessions = state.sessions.filter(session => session.expiresAt > now);
}

function getSessionToken(req) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) {
    return null;
  }
  return auth.slice(7);
}

function getAuth(req) {
  const token = getSessionToken(req);
  if (!token) {
    return null;
  }

  const state = readStore();
  cleanExpiredSessions(state);
  const tokenHash = hashValue(token);
  const session = state.sessions.find(item => item.tokenHash === tokenHash);
  if (!session) {
    return null;
  }

  const user = state.users.find(item => item.id === session.userId);
  if (!user) {
    return null;
  }

  if (session.expiresAt <= Date.now()) {
    updateStore(next => {
      cleanExpiredSessions(next);
    });
    return null;
  }

  return { user, token };
}

function requireAuth(req, res) {
  const auth = getAuth(req);
  if (!auth) {
    unauthorized(res);
    return null;
  }
  if (auth.user.suspended) {
    unauthorized(res, "Account suspended. Contact admin.");
    return null;
  }
  return auth;
}

function requireRole(res, user, roles) {
  if (!roles.includes(user.role)) {
    forbidden(res);
    return false;
  }
  return true;
}

function findDoctors(users) {
  return users.filter(user => user.role === "doctor" && !user.suspended).map(sanitizeUser);
}

function buildBootstrap(user, state) {
  const safeUsers = state.users.map(sanitizeUser);

  const appointments = state.appointments.filter(item => {
    if (user.role === "admin") return true;
    if (user.role === "doctor") return item.doctorId === user.id;
    if (user.role === "patient") return item.patientId === user.id;
    if (user.role === "pharmacist") return true;
    return false;
  });

  const prescriptions = state.prescriptions.filter(item => {
    if (user.role === "admin") return true;
    if (user.role === "doctor") return item.doctorId === user.id;
    if (user.role === "patient") return item.patientId === user.id;
    if (user.role === "pharmacist") return true;
    return false;
  });

  const labs = state.labs.filter(item => {
    if (user.role === "admin") return true;
    if (user.role === "patient") return item.patientId === user.id;
    return false;
  });

  return {
    user: sanitizeUser(user),
    users: safeUsers,
    appointments,
    prescriptions,
    labs,
    doctors: findDoctors(state.users)
  };
}

function validateRegistration(payload, state, { adminMode = false } = {}) {
  const errors = {};
  const role = payload.role;
  const email = normalizeEmail(payload.email || "");
  const needsGmail = role === "doctor" || role === "patient";

  if (!payload.name?.trim()) errors.name = "Full name is required.";
  if (!role) errors.role = "Role is required.";
  if (!email) errors.email = "Email is required.";
  else if (needsGmail && !isGmail(email)) errors.email = `${role === "doctor" ? "Doctor" : "Patient"} accounts must use a @gmail.com address.`;
  else if (!needsGmail && !isEmail(email)) errors.email = "Enter a valid email address.";

  if (state.users.some(user => user.role === role && normalizeEmail(user.email) === email)) {
    errors.email = "This email is already registered for this role.";
  }

  if (!payload.password) errors.password = "Password is required.";
  else if (payload.password.length < 8) errors.password = "Password must be at least 8 characters.";

  if (!payload.phone?.trim()) errors.phone = "Phone number is required.";
  else if (!isPhone(payload.phone)) errors.phone = "Enter a valid phone number.";

  if (role === "doctor" && !payload.licenseNo?.trim()) errors.licenseNo = "Medical license number is required.";
  if (role === "patient" && !payload.dob) errors.dob = "Date of birth is required.";
  if (role === "pharmacist" && !payload.pharmacy?.trim()) errors.pharmacy = "Pharmacy name is required.";
  if (role === "pharmacist" && !payload.licenseNo?.trim()) errors.licenseNo = "License number is required.";
  if (!adminMode && role === "admin" && payload.adminCode !== ADMIN_INVITE_CODE) errors.adminCode = "Invalid admin invitation code.";

  return { errors, email };
}

function createSession(state, userId) {
  const token = randomToken();
  const tokenHash = hashValue(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  state.sessions = state.sessions.filter(session => session.userId !== userId);
  state.sessions.push({ userId, tokenHash, expiresAt });
  return token;
}

function createUserRecord(payload, email, nextId) {
  return {
    id: nextId,
    role: payload.role,
    name: payload.name.trim(),
    email,
    passwordHash: hashValue(payload.password),
    phone: payload.phone.trim(),
    joined: formatJoined(),
    suspended: false,
    ...(payload.role === "doctor" ? { specialty: payload.specialty || "General Practice", licenseNo: payload.licenseNo.trim() } : {}),
    ...(payload.role === "patient" ? { dob: payload.dob } : {}),
    ...(payload.role === "pharmacist" ? { pharmacy: payload.pharmacy.trim(), licenseNo: payload.licenseNo.trim() } : {})
  };
}

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    notFound(res);
    return;
  }

  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  try {
    if (req.method === "GET" && path === "/api/health") {
      json(res, 200, { status: "ok" });
      return;
    }

    if (req.method === "POST" && path === "/api/auth/login") {
      const body = await parseBody(req);
      const email = normalizeEmail(body.email || "");
      if (!email || !body.password || !body.role) {
        badRequest(res, "Email, password, and role are required.");
        return;
      }

      const state = readStore();
      cleanExpiredSessions(state);
      const user = state.users.find(
        item =>
          item.role === body.role &&
          normalizeEmail(item.email) === email &&
          item.passwordHash === hashValue(body.password)
      );

      if (!user) {
        const existing = state.users.find(item => item.role === body.role && normalizeEmail(item.email) === email);
        badRequest(
          res,
          existing?.suspended
            ? "Account suspended. Contact admin."
            : existing
              ? "Incorrect password."
              : "No account found. Please register first."
        );
        return;
      }

      if (user.suspended) {
        unauthorized(res, "Account suspended. Contact admin.");
        return;
      }

      const token = createSession(state, user.id);
      updateStore(next => {
        next.sessions = state.sessions;
      });

      const freshState = readStore();
      json(res, 200, {
        token,
        ...buildBootstrap(user, freshState)
      });
      return;
    }

    if (req.method === "POST" && path === "/api/auth/register") {
      const body = await parseBody(req);
      const state = readStore();
      const { errors, email } = validateRegistration(body, state);
      if (Object.keys(errors).length > 0) {
        badRequest(res, "Please correct the highlighted fields.", errors);
        return;
      }

      let createdUser;
      let token;
      updateStore(next => {
        cleanExpiredSessions(next);
        createdUser = createUserRecord(body, email, next.nextIds.users);
        next.users.push(createdUser);
        next.nextIds.users += 1;
        token = createSession(next, createdUser.id);
      });

      const freshState = readStore();
      json(res, 201, {
        token,
        ...buildBootstrap(createdUser, freshState)
      });
      return;
    }

    if (req.method === "GET" && path === "/api/session") {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const state = readStore();
      json(res, 200, buildBootstrap(auth.user, state));
      return;
    }

    if (req.method === "POST" && path === "/api/auth/logout") {
      const token = getSessionToken(req);
      if (token) {
        updateStore(state => {
          state.sessions = state.sessions.filter(item => item.tokenHash !== hashValue(token));
        });
      }
      json(res, 200, { success: true });
      return;
    }

    if (req.method === "GET" && path === "/api/bootstrap") {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const state = readStore();
      json(res, 200, buildBootstrap(auth.user, state));
      return;
    }

    if (req.method === "GET" && path === "/api/users") {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin"])) return;
      const state = readStore();
      json(res, 200, { users: state.users.map(sanitizeUser) });
      return;
    }

    if (req.method === "POST" && path === "/api/users") {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin"])) return;
      const body = await parseBody(req);
      const state = readStore();
      const { errors, email } = validateRegistration(body, state, { adminMode: true });
      if (Object.keys(errors).length > 0) {
        badRequest(res, "Please correct the highlighted fields.", errors);
        return;
      }

      let createdUser;
      updateStore(next => {
        createdUser = createUserRecord(body, email, next.nextIds.users);
        next.users.push(createdUser);
        next.nextIds.users += 1;
      });

      json(res, 201, { user: sanitizeUser(createdUser) });
      return;
    }

    if (req.method === "PATCH" && path.startsWith("/api/users/") && path.endsWith("/suspend")) {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin"])) return;
      const id = Number(path.split("/")[3]);
      const body = await parseBody(req);
      let updatedUser = null;

      updateStore(state => {
        const user = state.users.find(item => item.id === id);
        if (!user || user.role === "admin") return;
        user.suspended = typeof body.suspended === "boolean" ? body.suspended : !user.suspended;
        updatedUser = sanitizeUser(user);
      });

      if (!updatedUser) {
        badRequest(res, "Unable to update this user.");
        return;
      }

      json(res, 200, { user: updatedUser });
      return;
    }

    if (req.method === "DELETE" && path.startsWith("/api/users/")) {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin"])) return;
      const id = Number(path.split("/")[3]);
      if (id === auth.user.id) {
        badRequest(res, "You cannot delete your own admin account.");
        return;
      }

      let removed = false;
      updateStore(state => {
        const before = state.users.length;
        state.users = state.users.filter(user => user.id !== id);
        removed = state.users.length !== before;
      });

      if (!removed) {
        badRequest(res, "User not found.");
        return;
      }

      json(res, 200, { success: true });
      return;
    }

    if (req.method === "GET" && path === "/api/appointments") {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const state = readStore();
      json(res, 200, { appointments: buildBootstrap(auth.user, state).appointments });
      return;
    }

    if (req.method === "POST" && path === "/api/appointments") {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin", "patient"])) return;
      const body = await parseBody(req);
      const state = readStore();
      const errors = {};

      const doctor = state.users.find(user => user.id === Number(body.doctorId) && user.role === "doctor");
      if (!doctor) errors.doctorId = "Please select a valid doctor.";
      if (!body.type?.trim()) errors.type = "Appointment type is required.";
      if (!body.date) errors.date = "Preferred date is required.";
      if (!body.time?.trim()) errors.time = "Preferred time is required.";

      if (Object.keys(errors).length > 0) {
        badRequest(res, "Please correct the highlighted fields.", errors);
        return;
      }

      let appointment;
      updateStore(next => {
        appointment = {
          id: next.nextIds.appointments,
          patientId: auth.user.id,
          patient: auth.user.name,
          doctorId: doctor.id,
          doctor: doctor.name,
          date: body.date,
          time: body.time.trim(),
          status: "pending",
          type: body.type.trim()
        };
        next.appointments.unshift(appointment);
        next.nextIds.appointments += 1;
      });

      json(res, 201, { appointment });
      return;
    }

    if (req.method === "GET" && path === "/api/prescriptions") {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const state = readStore();
      json(res, 200, { prescriptions: buildBootstrap(auth.user, state).prescriptions });
      return;
    }

    if (req.method === "POST" && path === "/api/prescriptions") {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["doctor"])) return;
      const body = await parseBody(req);
      const state = readStore();
      const patient = state.users.find(user => user.id === Number(body.patientId) && user.role === "patient");
      const errors = {};

      if (!patient) errors.patientId = "Please select a valid patient.";
      if (!body.diagnosis?.trim()) errors.diagnosis = "Diagnosis is required.";
      if (!Array.isArray(body.medications) || body.medications.length === 0) errors.medications = "Add at least one medication.";

      if (Object.keys(errors).length > 0) {
        badRequest(res, "Please correct the highlighted fields.", errors);
        return;
      }

      let prescription;
      updateStore(next => {
        prescription = {
          id: next.nextIds.prescriptions,
          patientId: patient.id,
          patient: patient.name,
          doctorId: auth.user.id,
          doctor: auth.user.name,
          date: new Date().toISOString().slice(0, 10),
          status: "active",
          diagnosis: body.diagnosis.trim(),
          medications: body.medications.map(item => item.trim()).filter(Boolean)
        };
        next.prescriptions.unshift(prescription);
        next.nextIds.prescriptions += 1;
      });

      json(res, 201, { prescription });
      return;
    }

    if (req.method === "PATCH" && path.startsWith("/api/prescriptions/") && path.endsWith("/dispense")) {
      const auth = requireAuth(req, res);
      if (!auth || !requireRole(res, auth.user, ["admin", "pharmacist"])) return;
      const id = Number(path.split("/")[3]);
      let prescription = null;

      updateStore(state => {
        const item = state.prescriptions.find(row => row.id === id);
        if (!item) return;
        item.status = "dispensed";
        prescription = item;
      });

      if (!prescription) {
        badRequest(res, "Prescription not found.");
        return;
      }

      json(res, 200, { prescription });
      return;
    }

    if (req.method === "GET" && path === "/api/labs") {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const state = readStore();
      json(res, 200, { labs: buildBootstrap(auth.user, state).labs });
      return;
    }

    notFound(res);
  } catch (error) {
    json(res, 500, { message: error.message || "Internal server error." });
  }
});

server.listen(PORT, () => {
  console.log(`MediConnect backend running on http://localhost:${PORT}`);
});

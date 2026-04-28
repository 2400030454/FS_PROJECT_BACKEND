import crypto from "node:crypto";

const hashPassword = password => crypto.createHash("sha256").update(password).digest("hex");

const joinedDate = value =>
  new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function createDefaultData() {
  const users = [
    {
      id: 1,
      role: "admin",
      name: "Sarah Chen",
      email: "admin@mediconnect.com",
      passwordHash: hashPassword("Admin@123"),
      phone: "555-0001",
      joined: joinedDate("2024-01-15"),
      suspended: false
    },
    {
      id: 2,
      role: "doctor",
      name: "Dr. James Wright",
      email: "drwright@gmail.com",
      passwordHash: hashPassword("Doctor@123"),
      phone: "555-0002",
      specialty: "Cardiology",
      licenseNo: "ML-001234",
      joined: joinedDate("2023-12-10"),
      suspended: false
    },
    {
      id: 3,
      role: "patient",
      name: "Alex Rivera",
      email: "alex.rivera@gmail.com",
      passwordHash: hashPassword("Patient@123"),
      phone: "555-0003",
      dob: "1990-05-15",
      joined: joinedDate("2024-02-03"),
      suspended: false
    },
    {
      id: 4,
      role: "pharmacist",
      name: "Maria Santos",
      email: "pharma@mediconnect.com",
      passwordHash: hashPassword("Pharma@123"),
      phone: "555-0004",
      pharmacy: "MediPharm",
      licenseNo: "PH-005678",
      joined: joinedDate("2023-11-05"),
      suspended: false
    },
    {
      id: 5,
      role: "doctor",
      name: "Dr. Sarah Park",
      email: "drsarahpark@gmail.com",
      passwordHash: hashPassword("Doctor@123"),
      phone: "555-0005",
      specialty: "General Practice",
      licenseNo: "ML-009876",
      joined: joinedDate("2024-01-22"),
      suspended: false
    },
    {
      id: 6,
      role: "patient",
      name: "Emma Johnson",
      email: "emma.johnson@gmail.com",
      passwordHash: hashPassword("Patient@123"),
      phone: "555-0006",
      dob: "1996-09-08",
      joined: joinedDate("2024-03-01"),
      suspended: false
    },
    {
      id: 7,
      role: "patient",
      name: "Carlos Mendez",
      email: "carlos.mendez@gmail.com",
      passwordHash: hashPassword("Patient@123"),
      phone: "555-0007",
      dob: "1972-11-12",
      joined: joinedDate("2024-03-07"),
      suspended: false
    }
  ];

  const appointments = [
    {
      id: 1,
      patientId: 3,
      patient: "Alex Rivera",
      doctorId: 2,
      doctor: "Dr. James Wright",
      date: "2026-05-10",
      time: "10:00 AM",
      status: "confirmed",
      type: "Cardiology Checkup"
    },
    {
      id: 2,
      patientId: 6,
      patient: "Emma Johnson",
      doctorId: 2,
      doctor: "Dr. James Wright",
      date: "2026-05-11",
      time: "2:00 PM",
      status: "pending",
      type: "Follow-up"
    },
    {
      id: 3,
      patientId: 7,
      patient: "Carlos Mendez",
      doctorId: 5,
      doctor: "Dr. Sarah Park",
      date: "2026-05-12",
      time: "11:00 AM",
      status: "completed",
      type: "General Consultation"
    },
    {
      id: 4,
      patientId: 3,
      patient: "Alex Rivera",
      doctorId: 5,
      doctor: "Dr. Sarah Park",
      date: "2026-05-14",
      time: "3:00 PM",
      status: "pending",
      type: "Lab Review"
    }
  ];

  const prescriptions = [
    {
      id: 1,
      patientId: 3,
      patient: "Alex Rivera",
      doctorId: 2,
      doctor: "Dr. James Wright",
      date: "2026-05-05",
      status: "active",
      medications: ["Lisinopril 10mg", "Aspirin 81mg"],
      diagnosis: "Hypertension"
    },
    {
      id: 2,
      patientId: 6,
      patient: "Emma Johnson",
      doctorId: 5,
      doctor: "Dr. Sarah Park",
      date: "2026-05-01",
      status: "dispensed",
      medications: ["Amoxicillin 500mg"],
      diagnosis: "Bacterial Infection"
    },
    {
      id: 3,
      patientId: 7,
      patient: "Carlos Mendez",
      doctorId: 2,
      doctor: "Dr. James Wright",
      date: "2026-04-28",
      status: "pending",
      medications: ["Metformin 500mg", "Vitamin D3"],
      diagnosis: "Type 2 Diabetes"
    }
  ];

  const labs = [
    { id: 1, patientId: 3, test: "Complete Blood Count", date: "2026-05-01", result: "Normal" },
    { id: 2, patientId: 3, test: "Lipid Panel", date: "2026-05-01", result: "High LDL" },
    { id: 3, patientId: 3, test: "HbA1c", date: "2026-04-20", result: "5.4% - Normal" }
  ];

  return {
    users,
    appointments,
    prescriptions,
    labs,
    sessions: [],
    nextIds: {
      users: 8,
      appointments: 5,
      prescriptions: 4,
      labs: 4
    }
  };
}

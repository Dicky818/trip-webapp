// ============================================================
// Core Domain Types for Trip-WebApp
// ============================================================

export interface Trip {
  Trip_ID: string;
  Trip_Name: string;
  Start_Date: string;
  End_Date: string;
  Base_Currency: string;
  Created_At: string;
  Updated_At: string;
  Status: string;
  Share_Code?: string;
  Owner_Display_Name?: string;
  Traveler_Names?: string[];
  Deleted_At?: string | null;
  // Share_Password removed — column dropped from DB for security
  Is_Owner?: boolean;
}

export interface TripCollaborator {
  id: string;
  trip_id: string;
  user_id: string;
  role: 'owner' | 'collaborator';
  joined_at: string;
  display_name?: string;
}

export interface UserProfile {
  User_ID: string;
  Display_Name: string;
  Created_At: string;
  Updated_At: string;
}

export interface FlightSegment {
  direction?: string;
  route: string;
  date: string;
  departureTime: string;
  arrivalTime: string;
  arrivalDate?: string;
  departureTimeZoneOffset?: number | string;
  arrivalTimeZoneOffset?: number | string;
  duration: string;
  flightNo: string;
}

export interface Flight {
  Flight_ID: string;
  Trip_ID: string;
  Flight_No: string;
  Flight_Date: string;
  Airline: string;
  Departure_Location: string;
  Arrival_Location: string;
  Departure_Time: string;
  Arrival_Time: string;
  Arrival_Date: string;
  Duration: string;
  Status: string;
  Source_Type: string;
  Attachment: string;
  Created_At: string;
  Updated_At: string;
}

export interface Accommodation {
  Accommodation_ID: string;
  Trip_ID: string;
  Name: string;
  Address: string;
  Check_In_Date: string;
  Check_Out_Date: string;
  Price: string | number;
  Attachment: string;
  Created_At: string;
  Updated_At: string;
}

export interface Booking {
  Booking_ID: string;
  Trip_ID: string;
  Booking_Name: string;
  Booking_Type: string;
  Location: string;
  Date: string;
  Price: string | number;
  Attachment: string;
  Created_At: string;
  Updated_At: string;
}

export interface ItineraryItem {
  Itinerary_ID: string;
  Trip_ID: string;
  Day_Number: string | number;
  Date: string;
  Time: string;
  Activity_Name?: string;
  Activity: string;
  Note?: string;
  Location?: string;
  Sort_Order: string | number;
  Created_At: string;
  Updated_At: string;
  Lat?: string | number;
  Lng?: string | number;
}

export interface ItineraryAlternative {
  Alt_ID: string;
  Trip_ID: string;
  Day_Number: number;
  Time?: string;
  Activity: string;
  Activity_Name?: string;
  Note?: string;
  Location?: string;
  Lat?: number;
  Lng?: number;
  Created_At: string;
}

export interface DayAccommodation {
  Day_Accommodation_ID: string;
  Trip_ID: string;
  Day_Number: string | number;
  Date: string;
  Accommodation_ID: string;
  Created_At: string;
  Updated_At: string;
}

export interface Expense {
  Expense_ID: string;
  Trip_ID: string;
  Date: string;
  Main_Category: string;
  Sub_Category: string;
  Note: string;
  Original_Amount: string | number;
  Currency: string;
  Exchange_Rate: string | number;
  Base_Amount: string | number;
  Payer: string;
  Payer_ID?: string | null;  // UUID reference to user_profiles.id
  Splitters: string;
  Splitter_IDs?: string[];  // UUID[] references to user_profiles.id
  Is_Settled?: string | boolean;
  // Flight-specific fields
  Flight_No?: string;
  Airline?: string;
  Departure_Location?: string;
  Arrival_Location?: string;
  Flight_Date?: string;
  Departure_Time?: string;
  Landing_Time?: string;
  Arrival_Date?: string;
  Arrival_Time?: string;
  Return_Landing_Time?: string;
  Flight_Status?: string;
  Flight_Segments?: FlightSegment[];
  // Accommodation-specific fields
  Accommodation_Name?: string;
  Accommodation_Address?: string;
  Check_In_Date?: string;
  Check_Out_Date?: string;
  // Rail pass fields
  Rail_Start_Date?: string;
  Rail_End_Date?: string;
  Rail_Order_No?: string;
  Rail_Platform?: string;
  // Rental-car fields
  Rental_Pickup_Date?: string;
  Rental_Return_Date?: string;
  // Insurance fields
  Insurance_Start_Date?: string;
  Insurance_End_Date?: string;
  // Booking flag
  Is_Booking?: boolean;
  Created_At: string;
  Updated_At: string;
}

export interface Category {
  Category_ID: string;
  Main_Category: string;
  Sub_Category: string;
  Is_Active: string;
  Created_At: string;
  Updated_At: string;
}

export interface ReceiptAnalysis {
  merchant: string | null;
  date: string | null;
  currency: string | null;
  amount: number | null;
  mainCategory: string | null;
  subCategory: string | null;
  note: string | null;
  confidence: 'high' | 'medium' | 'low';
}

export interface Member {
  Member_ID: string;
  Member_Name: string;
  Is_Active: string;
  Created_At: string;
  Updated_At: string;
}

// TripMember maps to trip_collaborators + user_profiles
// Member_ID = user_id, Member_Name = display_name
export interface TripMember {
  Trip_Member_ID: string;  // collaborator record id (or 'owner-{trip_id}' for owner)
  Trip_ID: string;
  Member_ID: string;        // user_id
  Member_Name: string;      // display_name from user_profiles
  Is_Owner: boolean;
  Created_At: string;
}

export interface Settlement {
  displayCurrency?: string;
  missingRateExpenses?: Array<{ expenseId: string; date: string; from: string; to: string }>;
  totalExpenseCount?: number;
  resolvedExpenseCount?: number;
  totalBase: number;
  categoryStats: Record<string, number>;
  memberBalances: Record<string, number>;
  memberPaid: Record<string, number>;
  memberOwed: Record<string, number>;
  settlements: Array<{ from: string; to: string; amount: number }>;
  // rawDebts[from][to] = total amount 'from' owes 'to' (before optimisation)
  rawDebts: Record<string, Record<string, number>>;
}

export interface PackingItem {
  id: string;
  name: string;
  checked: boolean;
  category: string;
}

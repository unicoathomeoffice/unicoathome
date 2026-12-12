// Areas of Dhaka city (DNCC + DSCC thanas and the neighbourhoods people name in an address) — suggestions for the
// "Area / thana" box in every address form, after the zones set in Settings → Zones. Free typing still works.
export const DHAKA_AREAS = [
  // DNCC — north
  'Adabor', 'Aftabnagar', 'Agargaon', 'Badda', 'Banani', 'Banani DOHS', 'Banasree', 'Baridhara', 'Baridhara DOHS', 'Bashundhara R/A',
  'Bhashantek', 'Bhatara', 'Cantonment', 'Dakshinkhan', 'Darus Salam', 'Dhanmondi', 'Diabari', 'Ibrahimpur', 'Gabtoli', 'Gulshan 1',
  'Gulshan 2', 'Hatirjheel', 'Jatrabari', 'Kafrul', 'Kalabagan', 'Kalshi', 'Kawran Bazar', 'Khilkhet', 'Kuril', 'Mirpur 1',
  'Mirpur 2', 'Mirpur 6', 'Mirpur 10', 'Mirpur 11', 'Mirpur 12', 'Mirpur 13', 'Mirpur 14', 'Mirpur DOHS', 'Mohakhali', 'Mohakhali DOHS',
  'Mohammadpur', 'Middle Badda', 'Merul Badda', 'Nadda', 'Nikunja 1', 'Nikunja 2', 'Niketan', 'Pallabi', 'Paikpara', 'Rampura',
  'Rupnagar', 'Shah Ali', 'Shahjadpur', 'Shewrapara', 'Kazipara', 'Sher-e-Bangla Nagar', 'Shyamoli', 'Tejgaon', 'Tejgaon I/A', 'Tejkunipara',
  'Turag', 'Uttara Sector 1', 'Uttara Sector 3', 'Uttara Sector 4', 'Uttara Sector 6', 'Uttara Sector 7', 'Uttara Sector 9', 'Uttara Sector 10',
  'Uttara Sector 11', 'Uttara Sector 12', 'Uttara Sector 13', 'Uttara Sector 14', 'Uttara Sector 18', 'Uttarkhan', 'Uttar Badda', 'Vatara',
  'Ashkona', 'Azampur', 'Abdullahpur', 'Dakshin Khan', 'Kallyanpur', 'Lalmatia', 'Mohammadi Housing', 'Japan Garden City', 'Asad Gate',
  'Agargaon Taltola', 'Monipuripara', 'Farmgate', 'Panthapath', 'Green Road', 'Kathalbagan', 'Hatirpool', 'Sukrabad', 'Rayer Bazar',
  'Jigatola', 'Zigatola', 'Shankar', 'Shekhertek', 'Baitul Aman Housing', 'Bosila', 'Beribadh', 'Mohakhali Wireless Gate', 'Tejturi Bazar',
  'Indira Road', 'Rajabazar', 'Nakhalpara', 'Arjatpara', 'Begunbari', 'Gudaraghat', 'Notun Bazar', 'Bawaliapara', 'Khilgaon Taltola',
  // DSCC — south
  'Azimpur', 'Bakshibazar', 'Bangshal', 'Banglamotor', 'Basabo', 'Chawkbazar', 'Demra', 'Dhaka University Area', 'Dholaikhal', 'Elephant Road',
  'Eskaton', 'Fakirapool', 'Gandaria', 'Gendaria', 'Goran', 'Gulistan', 'Hazaribagh', 'Jigatala', 'Kamalapur', 'Kamrangirchar',
  'Kakrail', 'Kalabagan', 'Khilgaon', 'Kotwali', 'Lalbagh', 'Lalbagh Fort Area', 'Malibagh', 'Malibagh Chowdhury Para', 'Manda', 'Mitford',
  'Mogbazar', 'Motijheel', 'Mugda', 'Mughdapara', 'Naya Paltan', 'Nawabpur', 'New Market', 'Nilkhet', 'Old Dhaka', 'Paltan',
  'Purana Paltan', 'Rajarbagh', 'Ramna', 'Rayerbagh', 'Sabujbagh', 'Sadarghat', 'Santinagar', 'Sayedabad', 'Segunbagicha', 'Shahbagh',
  'Shahjahanpur', 'Shantibagh', 'Shyampur', 'Siddheswari', 'Sutrapur', 'Tikatuli', 'Wari', 'Dhanmondi R/A', 'Science Lab', 'Kalabagan',
  'Moghbazar', 'Moulvibazar', 'Islampur', 'Armanitola', 'Babubazar', 'Postogola', 'Dayaganj', 'Jurain', 'Matuail', 'Sarulia',
  'Konapara', 'Dania', 'Rayerbag', 'Shonir Akhra', 'Kadamtali', 'Shekher Jaiga', 'Bashabo', 'Madartek', 'Nandipara', 'Meradia',
  'Banasree Block C', 'South Banasree', 'Goran Tempu Stand', 'Kalachandpur', 'Shiddheshwari', 'Mouchak', 'Paribagh', 'Kataban', 'Bata Signal',
  'Puran Dhaka', 'Hazaribag', 'Lalbag', 'Kamrangir Char', 'Keraniganj', 'Zinzira', 'Aganagar',
  // edges people often give as "Dhaka"
  'Savar', 'Ashulia', 'Tongi', 'Gazipur', 'Narayanganj', 'Siddhirganj', 'Fatullah', 'Purbachal', 'Rupganj',
] as const

/**
 * Neighbourhoods people write in an address (often with East / West / North / South — পূর্ব / পশ্চিম / উত্তর /
 * দক্ষিণ, "purbo / poschim / uttor / dokkhin"): known to the smart fill and the area suggestions, but not zones.
 */
export const DHAKA_PLACES = [
  'Uttara', 'Mirpur', 'East Rajabazar', 'West Rajabazar', 'East Nakhalpara', 'West Nakhalpara', 'East Tejturi Bazar', 'West Tejturi Bazar', 'West Agargaon',
  'East Kafrul', 'West Kafrul', 'East Shewrapara', 'West Shewrapara', 'East Kazipara', 'West Kazipara', 'North Badda', 'South Badda',
  'East Badda', 'West Badda', 'North Jatrabari', 'South Jatrabari', 'East Jurain', 'West Jurain', 'North Shahjahanpur', 'South Shahjahanpur',
  'East Goran', 'West Goran', 'North Kamalapur', 'South Kamalapur', 'East Basabo', 'West Basabo', 'North Mugda', 'South Mugda',
  'West Dhanmondi', 'East Dhanmondi', 'West Mirpur', 'North Mohakhali', 'South Mohakhali', 'East Monipur', 'West Monipur', 'Monipur',
  'East Malibagh', 'West Malibagh', 'North Shajahanpur', 'East Rampura', 'West Rampura', 'East Hajipara', 'West Hajipara', 'Hajipara',
  'North Kafrul', 'South Kafrul', 'Ibrahimpur', 'Senpara Parbata', 'Pirerbag', 'Shah Ali Bag', 'Ahmed Nagar', 'Paikpara',
  'Tolarbag', 'Rupnagar Abashik', 'Kallyanpur', 'Darussalam', 'Mohammadia Housing', 'Adabor', 'Shekhertek', 'Nobodoy Housing',
  'Chankharpul', 'Bangshal', 'Siddique Bazar', 'Nazira Bazar', 'Lalbagh Kella', 'Rayer Bazar',
  'Kalabagan Lake Circus', 'Lake Circus', 'Hatirpool', 'Eskaton Garden', 'New Eskaton',
  'Moghbazar Wireless', 'Shantinagar', 'Kakrail', 'Segun Bagicha', 'Naya Paltan', 'Arambagh', 'Fakirapool',
  'Tejgaon Industrial Area', 'Begunbari', 'Kawran Bazar', 'Panthapath', 'Sukrabad', 'Bashundhara Residential Area', 'Aftab Nagar',
  'Banasree', 'Meradia', 'Nandipara', 'Khilgaon Chowdhury Para', 'Sipahibagh', 'Goran', 'Taltola',
] as const

/** Bangladesh's 64 districts (with common second spellings) — addresses outside Dhaka: "…, Ramgati, Lakshmipur" */
export const BD_DISTRICTS = [
  'Bagerhat', 'Bandarban', 'Barguna', 'Barishal', 'Barisal', 'Bhola', 'Bogura', 'Bogra', 'Brahmanbaria', 'Chandpur', 'Chapainawabganj', 'Chattogram', 'Chittagong', 'Chattagram',
  'Chuadanga', "Cox's Bazar", 'Coxs Bazar', 'Cumilla', 'Comilla', 'Dhaka', 'Dinajpur', 'Faridpur', 'Feni', 'Gaibandha', 'Gazipur', 'Gopalganj', 'Habiganj', 'Jamalpur',
  'Jashore', 'Jessore', 'Jhalokati', 'Jhenaidah', 'Joypurhat', 'Khagrachhari', 'Khulna', 'Kishoreganj', 'Kurigram', 'Kushtia', 'Lakshmipur', 'Laxmipur', 'Lalmonirhat',
  'Madaripur', 'Magura', 'Manikganj', 'Meherpur', 'Moulvibazar', 'Munshiganj', 'Mymensingh', 'Naogaon', 'Narail', 'Narayanganj', 'Narsingdi', 'Natore', 'Netrokona',
  'Nilphamari', 'Noakhali', 'Pabna', 'Panchagarh', 'Patuakhali', 'Pirojpur', 'Rajbari', 'Rajshahi', 'Rangamati', 'Rangpur', 'Satkhira', 'Shariatpur', 'Sherpur',
  'Sirajganj', 'Sunamganj', 'Sylhet', 'Tangail', 'Thakurgaon',
] as const
/** division names people add at the end ("…, Chattagram") — dropped from the road line */
export const BD_DIVISIONS = ['Dhaka', 'Chattogram', 'Chittagong', 'Chattagram', 'Khulna', 'Rajshahi', 'Barishal', 'Barisal', 'Sylhet', 'Rangpur', 'Mymensingh', 'Bangladesh'] as const

/** The zones first (in their order), then every Dhaka area not already listed — case-insensitive, no repeats. */
export function areaSuggestions(zones: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const a of [...zones, ...[...DHAKA_AREAS, ...DHAKA_PLACES].sort((x, y) => x.localeCompare(y))]) {
    const k = a.trim().toLowerCase()
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(a.trim())
  }
  return out
}

// Second spellings of an area already in the list, and single spots inside an area — fine as address suggestions,
// but not zones of their own (Settings → Zones → "Add all Dhaka city areas").
const NOT_A_ZONE = new Set(
  [
    'Zigatola', 'Jigatala', 'Gendaria', 'Lalbag', 'Hazaribag', 'Rayerbag', 'Kamrangir Char', 'Moghbazar', 'Bashabo', 'Shiddheshwari',
    'Puran Dhaka', 'Dakshin Khan', 'Vatara', 'Mughdapara', 'Dhanmondi R/A', 'Bashundhara R/A', 'Lalbagh Fort Area', 'Banasree Block C',
    'South Banasree', 'Goran Tempu Stand', 'Mohakhali Wireless Gate', 'Malibagh Chowdhury Para', 'Agargaon Taltola', 'Khilgaon Taltola',
  ].map((x) => x.toLowerCase()),
)

/** Dhaka areas to add as zones: one spelling each, A–Z, without the ones already there (case-insensitive). */
export function dhakaZoneAreas(existing: string[] = []): string[] {
  const seen = new Set(existing.map((x) => x.trim().toLowerCase()))
  const out: string[] = []
  for (const a of [...DHAKA_AREAS].sort((x, y) => x.localeCompare(y))) {
    const k = a.trim().toLowerCase()
    if (!k || seen.has(k) || NOT_A_ZONE.has(k)) continue
    seen.add(k)
    out.push(a.trim())
  }
  return out
}

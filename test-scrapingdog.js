// test-scrapingdog.js

async function testScrapingDog(query, checkIn, checkOut) {
    const API_KEY = '69acf603b375ce7fc291714e';
    const url = `https://api.scrapingdog.com/google_hotels?api_key=${API_KEY}&query=${encodeURIComponent(query)}&check_in_date=${checkIn}&check_out_date=${checkOut}&adults=2&children=0&currency=INR&language=en&country=in`;

    console.log(`\n[ScrapingDog] Testing: ${query}`);
    console.log(`[ScrapingDog] Requested: ${checkIn} -> ${checkOut}`);
    console.log(`[ScrapingDog] URL: ${url}`);

    try {
        const response = await fetch(url);
        const data = await response.json();

        console.log('\n=== API RESPONSE ===');
        if (data.status === 'success' || data.hotel_name) {
            console.log(`Hotel: ${data.hotel_name}`);
            console.log(`Dates in Result: ${data.check_in_date} -> ${data.check_out_date}`);
            console.log(`Currency: ${data.currency}`);

            console.log('\nBooking Options:');
            if (data.booking_options) {
                data.booking_options.forEach(option => {
                    console.log(`- ${option.name}: ${option.price} (Official: ${option.official_site ? 'YES' : 'NO'})`);
                });
            } else {
                console.log('No booking options found.');
            }
        } else {
            console.log('Unexpected response structure:', JSON.stringify(data, null, 2));
        }
        return data;
    } catch (error) {
        console.error('Error calling ScrapingDog:', error.message);
    }
}

// Get args from command line or use defaults
const query = process.argv[2] || "Neemrana Fort-Palace 15th Century Delhi-Jaipur Highway";
const checkIn = process.argv[3] || "2026-03-24";
const checkOut = process.argv[4] || "2026-03-25";

testScrapingDog(query, checkIn, checkOut);

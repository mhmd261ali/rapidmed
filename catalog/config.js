// Deploying the catalog:
// 1. Deploy the RapidMed API (backend) and note its public URL.
// 2. Set that URL here (no trailing slash), e.g. "https://api.your-domain.com".
// 3. Deploy this whole `catalog` folder to any static host (Vercel, Netlify,
//    GitHub Pages, Cloudflare Pages, S3, nginx...) on your other URL.
// Locally it talks to the API running on port 4000.
window.CATALOG_API_URL = 'http://localhost:4000';

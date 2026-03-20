# Slice 2: User Dependencies Analysis

This document details EXACTLY what you need to provide to run the LinkedIn Content Manager. Follow each section step-by-step.

---

## Required: LinkedIn OAuth Credentials

You MUST create a LinkedIn Developer App to get OAuth credentials. This is FREE.

### Step-by-Step Setup

#### Step 1: Create a LinkedIn Developer Account
1. Go to https://www.linkedin.com/developers/
2. Click "Create app" (or sign in if you have an account)
3. Accept the LinkedIn API Terms of Use

#### Step 2: Create Your App
1. Click "Create app" button
2. Fill in the form:
   - **App name**: `Content Manager` (or any name you prefer)
   - **LinkedIn Page**: Select your personal LinkedIn profile or company page
   - **Privacy policy URL**: Can use `https://localhost/privacy` (for personal use)
   - **App logo**: Optional, upload any image
3. Click "Create app"

#### Step 3: Enable the Share API Product
1. In your app dashboard, go to "Products" tab
2. Find "Share on LinkedIn" and click "Request access"
3. Wait for approval (usually instant for personal use)

#### Step 4: Get Your Credentials
1. Go to "Auth" tab in your app
2. Copy these values:
   - **Client ID** (looks like: `86abcdef12345678`)
   - **Client Secret** (looks like: `AbCdEfGhIjKlMnOp`)
3. Add `http://localhost:3000/auth/linkedin/callback` to "Authorized redirect URLs"
4. Add `r_basicprofile` and `w_member_social` to "OAuth 2.0 scopes"

#### Step 5: Store Credentials Securely
Create a `.env` file in the project root:

```bash
# LinkedIn OAuth Credentials
LINKEDIN_CLIENT_ID=your_client_id_here
LINKEDIN_CLIENT_SECRET=your_client_secret_here
LINKEDIN_REDIRECT_URI=http://localhost:3000/auth/linkedin/callback

# Application Settings
PORT=3000
NODE_ENV=development
DATABASE_PATH=./data/content.db
UPLOADS_DIR=./uploads
```

⚠️ **NEVER commit `.env` to git!** It's already in `.gitignore`.

---

## Required: Infrastructure

### Option A: Run on Your Local Machine

**Requirements:**
- Node.js 18+ (LTS recommended)
- npm or yarn
- ~100MB disk space
- Internet connection for LinkedIn API

**Check your Node version:**
```bash
node --version  # Should be v18.x.x or higher
```

**Install Node.js if needed:**
- macOS: `brew install node`
- Ubuntu/Debian: `sudo apt install nodejs npm`
- Windows: Download from https://nodejs.org/

### Option B: Run on Your VPS

**Requirements:**
- Any VPS with 512MB RAM minimum
- Ubuntu 20.04+ or similar Linux
- Node.js 18+
- Process manager (PM2 recommended for auto-restart)

**Why VPS might be better:**
- Runs 24/7 (scheduling works even when your laptop is off)
- Accessible from anywhere
- More reliable for scheduled posts

---

## Required: Initial Authentication

After setting up credentials, you must authenticate once to get your access tokens.

### One-Time Setup Process

1. **Start the application:**
   ```bash
   npm run dev
   ```

2. **Open your browser:**
   Navigate to `http://localhost:3000/auth/linkedin`

3. **Authorize the app:**
   - Log in to LinkedIn if prompted
   - Click "Allow" to grant permissions
   - You'll be redirected back with a success message

4. **Tokens are stored automatically:**
   - Access token (valid 60 minutes)
   - Refresh token (valid 60 days, auto-renews)
   - Stored in database (encrypted)

5. **You're ready to use the app!**

---

## Ongoing Maintenance

### Token Refresh (Automatic)

The app handles token refresh automatically:
- Access tokens refresh every 50 minutes (before 60-min expiry)
- Refresh tokens extend for another 60 days each use
- **You don't need to do anything**

### Manual Re-authentication (Rare)

You only need to re-authenticate if:
- You revoke app access on LinkedIn
- Refresh token expires (after 60 days of non-use)
- You change your LinkedIn password

**To re-authenticate:**
```bash
# Clear existing tokens
npm run auth:reset

# Then re-run the auth flow
npm run dev
# Visit http://localhost:3000/auth/linkedin
```

### Database Backup (Recommended)

**Manual backup:**
```bash
# Copy the database file
cp data/content.db backups/content-$(date +%Y%m%d).db

# Copy uploads
cp -r uploads backups/uploads-$(date +%Y%m%d)
```

**Automated backup (cron):**
```bash
# Add to crontab (runs daily at 2am)
0 2 * * * cp /path/to/data/content.db /path/to/backups/content-$(date +\%Y\%m\%d).db
```

---

## Security Considerations

### What Stays Local

✅ **Your data stays on your machine:**
- Database file (`data/content.db`)
- Uploaded images (`uploads/`)
- OAuth tokens (encrypted in database)
- Draft posts and scheduling data

### What Goes to LinkedIn

🌐 **Only published content goes to LinkedIn:**
- Posts you explicitly schedule/publish
- Profile information (for authentication)
- Nothing else leaves your machine

### Security Best Practices

1. **Protect your `.env` file:**
   ```bash
   chmod 600 .env
   ```

2. **Backup your database regularly**

3. **Keep your LinkedIn credentials secure:**
   - Don't share Client ID/Secret
   - If compromised, regenerate in LinkedIn Developer portal

4. **Run on HTTPS in production:**
   - Use a reverse proxy (nginx) with SSL
   - Let's Encrypt provides free certificates

---

## Rate Limits & Limitations

### LinkedIn API Limits (Free Tier)

| Limit | Value | What this means |
|-------|-------|-----------------|
| Daily API calls | 500 | ~20 posts with checks |
| Daily posts | 100 | More than enough |
| Token expiry | 60 min | Auto-refreshed |
| Refresh token expiry | 60 days | Extended with each use |

### Application Limitations

- Single user only (personal use)
- No team collaboration features
- No analytics beyond basic post status
- Images must be uploaded manually (no URL fetching)

---

## Troubleshooting Checklist

### "Failed to authenticate"
- [ ] Check Client ID and Secret in `.env`
- [ ] Verify redirect URI matches LinkedIn app settings
- [ ] Ensure `http://` vs `https://` matches exactly

### "Token expired"
- [ ] Run `npm run auth:reset`
- [ ] Re-authenticate at `/auth/linkedin`

### "Rate limit exceeded"
- [ ] Wait 24 hours for limit reset
- [ ] Check app isn't making unnecessary API calls

### "Database errors"
- [ ] Ensure `data/` directory exists and is writable
- [ ] Check disk space
- [ ] Restore from backup if corrupted

---

## Summary Checklist

Before using the app, complete these steps:

- [ ] Created LinkedIn Developer App
- [ ] Enabled "Share on LinkedIn" product
- [ ] Copied Client ID and Client Secret
- [ ] Created `.env` file with credentials
- [ ] Installed Node.js 18+
- [ ] Ran `npm install`
- [ ] Started app with `npm run dev`
- [ ] Completed OAuth flow at `/auth/linkedin`
- [ ] Verified first test post works

**Estimated setup time:** 15-30 minutes

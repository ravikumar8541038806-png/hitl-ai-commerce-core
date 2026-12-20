# StambhaOne website update guide

Public website [stambhaone.pages.dev](https://stambhaone.pages.dev) hai. GitHub par repository `hitl-ai-commerce-core` ki `main` branch mein push karte hi Cloudflare do alag builds chalata hai.

| Kya badalna hai | File |
| --- | --- |
| Homepage ka text aur social links | apps/public-portal/index.html |
| Legal page aur uske social links | apps/public-portal/legal.html |
| Rang, spacing aur layout | apps/public-portal/src/styles.css |
| Calculator, search aur inquiry form ka behaviour | apps/public-portal/public/app.js |

Generated `dist` folder mein edit mat karo. Agla build usko dobara banata hai.

## CMD se update

Kaam shuru karne se pehle ye commands chalao. Agar pehle se changes hain, unko review karo. Pull fail ho to force mat karo.

```bat
cd /d D:\hitl-ai-commerce-core
git status -sb
git pull --ff-only origin main
```

Branch main honi chahiye. Files edit aur save karne ke baad local check karo. Kisi bhi command mein error aaye to push se pehle resolve karo.

```bat
npm run build -w @hitl/public-portal
node apps/public-portal/scripts/test-portal.mjs
npm run preview -w @hitl/public-portal
```

CMD mein dikhaya local link kholo. Local preview par live offers block ho sakte hain. Real customer details se test mat karo. Ctrl+C se preview band karo.

Neeche sirf homepage change ka example hai. Baaki approved files ke liye alag git add lagao. Password, OTP, bot token aur .env kabhi add mat karo.

```bat
git status -sb
git add -- apps/public-portal/index.html
git diff --cached
git commit -m "Update homepage text"
git push origin main
git log -1 --oneline
```

## Live result

Cloudflare dashboard mein Workers & Pages kholo. Website ke liye stambhaone aur API ke liye hitl-ai-commerce-core ke Deployments dekho. Dono par latest commit ka pehla hissa match karo. Phir public website par Ctrl+F5 karo.

Pages build command `npm run build -w @hitl/public-portal` hai. Output `apps/public-portal/dist` hai. Worker command `npx wrangler deploy --cwd workers/api-core` hai. In settings ko har update par badalne ki zaroorat nahi hai.

## Galti wapas lena

Pehle git status se check karo ki pending changes nahi hain. Simple update mein sirf galat commit ko undo karne ke liye neeche BAD_COMMIT_ID ki jagah uska actual ID likho. Conflict, merge commit ya database change ho to ruk kar review karao.

```bat
git log -5 --oneline
git revert --no-edit BAD_COMMIT_ID
npm run build -w @hitl/public-portal
git push origin main
```

Push tabhi karo jab revert aur build successful hon. Revert se naya commit banta hai. Purani history safe rehti hai. Database records aur pehle bheje gaye messages Git se undo nahi hote.

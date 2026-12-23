# storage.jaeg.click

A private file drive, mostly for STL files, with some documents. It has folders,
search across the whole drive, uploads of files or whole folders, a 3D preview for
STL files, and previews for images, PDFs and text.

Served at [storage.jaeg.click](https://storage.jaeg.click). Only the jaeg.click
site admin can use it.

## How it works

- **Files** are in Supabase Storage on the jaeg.click server, in a private bucket
  called `drive`. The bucket, the rules that keep everyone else out, and the
  `drive_files()` function that lists it are in the Jaeg.click repo, in
  `supabase/migrations/drive_0001_init.sql`.
- **Sign-in** is shared with every app on `*.jaeg.click`. `is_site_admin()` decides
  who gets in, and the database checks it on every request.
- **Uploads** go up in 6 MB pieces, two files at a time. If one is interrupted, add
  the same file to the same folder again within a day and it carries on where it
  stopped. The limit is 500 MB per file.
- **Names** are changed where Storage can't hold them: accents are dropped, `[ ]`
  become `( )`, and other symbols become `_`. A file whose name is taken gets a
  number, and nothing is overwritten.

## Run it

Copy `.env.example` to `.env.local` and fill it in, then:

```sh
npm install
npm run dev
```

`npm test`, `npm run lint` and `npm run build` are what CI runs.

## Deploying

On the server, after a change is on `main`: `sudo jaeg deploy storage`.

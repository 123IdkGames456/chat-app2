# ChatApp2 Image Library

Put image files in this `library/` folder, then add each filename to `index.json`.

Example `index.json`:

```json
[
  "landscape.jpg",
  "avatar-art.png"
]
```

The website loads `index.json` and the image files from its own deployed site origin. The attachment picker displays the images in the Library tab. Selecting a Library image sends it through the same file-transfer flow as a device upload.

Supported image formats depend on the browser. Keep each image below the chat's 20 MB file limit.

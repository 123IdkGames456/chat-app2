# ChatApp2 Media Library

Put image and video files anywhere inside this `library/` folder. Subfolders are supported.

The ChatApp2 attachment picker automatically scans the public GitHub repository's `library/` folder and its subfolders. It does not need a JSON manifest or a manually maintained file list.

The picker uses the GitHub API only to discover filenames and folders. Previews and media uploads are loaded from the deployed website's own `/library/` paths, not from GitHub's file-download URLs.

Supported image types: PNG, JPG/JPEG, GIF, WebP, AVIF, BMP and SVG.

Supported video types: MP4, WebM, MOV, M4V and OGV.

Files need to be committed to the repository and deployed to the website before they appear in the picker. Keep individual files below the chat's 20 MB attachment limit.

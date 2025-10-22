/* Minimal OpenCV.js-based segmentation prototype for mobile browsers.
   Serve over HTTPS or use GitHub Pages so getUserMedia will work on Android.
*/

let video = document.getElementById('video');
let canvasOut = document.getElementById('output');
let ctxOut = canvasOut.getContext('2d');
let statusEl = document.getElementById('status');
let startBtn = document.getElementById('start');
let stopBtn = document.getElementById('stop');
let captureBtn = document.getElementById('capture');
let threshCtrl = document.getElementById('thresh');
let houghP2Ctrl = document.getElementById('houghP2');

let streaming = false;
let srcMat, grayMat, threshMat, hierarchy, contours;
let processInterval = null;

function onOpenCvReady() {
  statusEl.textContent = 'OpenCV.js loaded';
  console.log('OpenCV.js', cv.getBuildInformation());
  startBtn.disabled = false;
  captureBtn.disabled = false;
}

// start webcam (with environment facing camera suggestion for phones)
startBtn.addEventListener('click', async () => {
  if (streaming) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: { ideal: "environment" } },
      audio: false
    });
    video.srcObject = stream;
    video.play();
    video.onloadedmetadata = () => {
      initMats();
      streaming = true;
      statusEl.textContent = 'Streaming';
      // lower frequency on mobile to reduce CPU: ~8-10 fps
      processInterval = setInterval(processFrame, 120);
    };
  } catch (err) {
    statusEl.textContent = 'Error accessing camera: ' + err.message;
    console.error(err);
  }
});

stopBtn.addEventListener('click', () => {
  streaming = false;
  clearInterval(processInterval);
  let tracks = video.srcObject ? video.srcObject.getTracks() : [];
  tracks.forEach(t => t.stop());
  video.srcObject = null;
  statusEl.textContent = 'Stopped';
  releaseMats();
});

captureBtn.addEventListener('click', () => {
  if (!streaming) return;
  processFrame(true); // force one immediate frame and keep display
});

// allocate mats matching video size
function initMats() {
  let w = video.videoWidth, h = video.videoHeight;
  canvasOut.width = w; canvasOut.height = h;
  srcMat = new cv.Mat(h, w, cv.CV_8UC4);
  grayMat = new cv.Mat(h, w, cv.CV_8UC1);
  threshMat = new cv.Mat(h, w, cv.CV_8UC1);
  contours = new cv.MatVector();
  hierarchy = new cv.Mat();
}

// free mats
function releaseMats() {
  try {
    srcMat.delete(); grayMat.delete(); threshMat.delete();
    contours.delete(); hierarchy.delete();
  } catch (e) {}
}

// main processing loop
function processFrame(force=false) {
  if (!streaming || !srcMat) return;
  // draw video frame to canvas and read pixels
  ctxOut.drawImage(video, 0, 0, canvasOut.width, canvasOut.height);
  let imageData = ctxOut.getImageData(0, 0, canvasOut.width, canvasOut.height);
  srcMat.data.set(imageData.data);

  // convert to gray
  cv.cvtColor(srcMat, grayMat, cv.COLOR_RGBA2GRAY);

  // threshold (like Python)
  let threshVal = parseInt(threshCtrl.value, 10);
  cv.threshold(grayMat, threshMat, threshVal, 255, cv.THRESH_BINARY);

  // find contours
  cv.findContours(threshMat, contours, hierarchy, cv.RETR_TREE, cv.CHAIN_APPROX_SIMPLE);

  // prepare overlay
  let out = new cv.Mat();
  cv.cvtColor(grayMat, out, cv.COLOR_GRAY2RGBA);

  // draw filtered contours (area threshold approximate)
  for (let i = 0; i < contours.size(); ++i) {
    let c = contours.get(i);
    let area = cv.contourArea(c);
    if (area > 10000) { // tune this threshold for your phone
      cv.drawContours(out, contours, i, [0, 255, 0, 255], 2, cv.LINE_8, hierarchy, 100);
    }
    c.delete();
  }

  // Hough circles on grayscale (tune params)
  let circles = new cv.Mat();
  let param2 = parseInt(houghP2Ctrl.value, 10);
  try {
    cv.HoughCircles(grayMat, circles, cv.HOUGH_GRADIENT, 1, 50, 50, param2, 0, 0);
    for (let i = 0; i < circles.cols; ++i) {
      let x = circles.data32F[i * 3];
      let y = circles.data32F[i * 3 + 1];
      let r = circles.data32F[i * 3 + 2];
      cv.circle(out, new cv.Point(x, y), 3, [255, 0, 0, 255], -1);
      cv.circle(out, new cv.Point(x, y), r, [255, 0, 0, 255], 2);
    }
  } catch (e) {
    console.warn('HoughCircles error', e);
  } finally {
    circles.delete();
  }

  // display overlay
  cv.imshow('output', out);
  out.delete();

  if (force) statusEl.textContent = 'Captured frame displayed';
}

// handle orientation / size changes
video.addEventListener('loadeddata', () => {
  if (video.videoWidth && video.videoHeight) {
    canvasOut.width = video.videoWidth;
    canvasOut.height = video.videoHeight;
  }
});

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

class RoomScanner {
  constructor() {
    this.points = [];
    this.isScanning = false;
    this.isModelReady = false;
    this.videoReady = false;
    
    // Initialize everything in sequence
    this.init();
  }

  async init() {
    try {
      await this.initializeDetector();
      await this.initializeCamera();
      this.initializeThreeJS();
      this.setupEventListeners();
    } catch (error) {
      console.error('Initialization error:', error);
      document.getElementById('instructions').textContent = 'Error initializing scanner: ' + error.message;
    }
  }

  async initializeDetector() {
    try {
      this.detector = await poseDetection.createDetector(
        poseDetection.SupportedModels.BlazePose,
        { 
          runtime: 'tfjs',
          modelType: 'full'
        }
      );
      this.isModelReady = true;
      console.log('Pose detector initialized successfully');
    } catch (error) {
      console.error('Error initializing pose detector:', error);
      throw new Error('Failed to initialize pose detector');
    }
  }

  async initializeCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: 'environment',
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        } 
      });
      
      const video = document.getElementById('video');
      video.srcObject = stream;
      
      // Wait for video to be ready
      await new Promise((resolve) => {
        video.onloadedmetadata = () => {
          video.play().then(resolve);
        };
      });
      
      this.trackingCanvas = document.getElementById('trackingCanvas');
      this.trackingCtx = this.trackingCanvas.getContext('2d');
      
      // Set canvas size to match video
      this.trackingCanvas.width = video.videoWidth || 640;
      this.trackingCanvas.height = video.videoHeight || 480;
      
      this.videoReady = true;
      document.getElementById('startBtn').disabled = false;
      document.getElementById('instructions').textContent = 'Click Start Scanning to begin';
      
      console.log('Camera initialized successfully', {
        width: video.videoWidth,
        height: video.videoHeight
      });
    } catch (error) {
      console.error('Error accessing camera:', error);
      throw new Error('Failed to access camera');
    }
  }

  initializeThreeJS() {
    // Set up Three.js scene
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    
    const canvas = document.getElementById('threejsCanvas');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    
    // Add lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5);
    directionalLight.position.set(10, 10, 10);
    this.scene.add(directionalLight);
    
    // Add orbit controls
    this.controls = new OrbitControls(this.camera, canvas);
    
    // Position camera
    this.camera.position.z = 5;
    
    // Start render loop
    this.animate();
  }

  setupEventListeners() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    
    startBtn.addEventListener('click', () => {
      if (!this.isModelReady || !this.videoReady) {
        console.warn('System not ready:', {
          modelReady: this.isModelReady,
          videoReady: this.videoReady
        });
        return;
      }
      this.startScanning();
    });
    
    stopBtn.addEventListener('click', () => this.stopScanning());
  }

  async startScanning() {
    if (!this.detector || !this.videoReady) {
      console.error('Cannot start scanning - system not ready');
      return;
    }
    
    this.isScanning = true;
    document.getElementById('startBtn').disabled = true;
    document.getElementById('stopBtn').disabled = false;
    document.getElementById('instructions').textContent = 'Point your camera around the room slowly';
    
    // Clear previous points
    this.points = [];
    document.getElementById('pointCount').textContent = '0';
    
    console.log('Starting scan...');
    this.scanFrame();
  }

  async scanFrame() {
    if (!this.isScanning) return;

    const video = document.getElementById('video');
    
    try {
      // Ensure video is playing and ready
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const poses = await this.detector.estimatePoses(video, {
          flipHorizontal: false
        });
        
        // Clear previous frame
        this.trackingCtx.clearRect(0, 0, this.trackingCanvas.width, this.trackingCanvas.height);
        
        if (poses && poses.length > 0) {
          const keypoints = poses[0].keypoints;
          
          this.trackingCtx.fillStyle = '#00ff00';
          keypoints.forEach(point => {
            if (point.score > 0.5) {
              this.points.push({
                x: point.x / 100,
                y: -point.y / 100,
                z: (point.z || 0) / 100
              });
              
              this.trackingCtx.beginPath();
              this.trackingCtx.arc(point.x, point.y, 4, 0, 2 * Math.PI);
              this.trackingCtx.fill();
            }
          });
          
          document.getElementById('pointCount').textContent = this.points.length;
        }
      }
    } catch (error) {
      console.error('Error in pose detection:', error);
      document.getElementById('instructions').textContent = 'Error during scanning: ' + error.message;
    }
    
    if (this.isScanning) {
      requestAnimationFrame(() => this.scanFrame());
    }
  }

  stopScanning() {
    this.isScanning = false;
    document.getElementById('startBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;
    this.generate3DModel();
  }

  generate3DModel() {
    if (this.points.length < 4) {
      console.log('Not enough points collected');
      return;
    }

    // Create point cloud from collected points
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(this.points.length * 3);
    
    this.points.forEach((point, i) => {
      positions[i * 3] = point.x;
      positions[i * 3 + 1] = point.y;
      positions[i * 3 + 2] = point.z;
    });
    
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    
    const material = new THREE.PointsMaterial({ 
      size: 0.05,
      color: 0x00ff00
    });
    
    const pointCloud = new THREE.Points(geometry, material);
    this.scene.add(pointCloud);
    
    try {
      // Try to create surfaces using convex hull
      const vectors = this.points.map(p => new THREE.Vector3(p.x, p.y, p.z));
      const shape = new ConvexGeometry(vectors);
      
      const meshMaterial = new THREE.MeshPhongMaterial({
        color: 0x156289,
        emissive: 0x072534,
        side: THREE.DoubleSide,
        flatShading: true,
        transparent: true,
        opacity: 0.7
      });
      
      const mesh = new THREE.Mesh(shape, meshMaterial);
      this.scene.add(mesh);
    } catch (error) {
      console.error('Error generating 3D model:', error);
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

// Initialize the scanner when the page loads
window.addEventListener('DOMContentLoaded', () => {
  new RoomScanner();
});
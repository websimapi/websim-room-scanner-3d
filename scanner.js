import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

class RoomScanner {
  constructor() {
    this.points = [];
    this.isScanning = false;
    this.initializeCamera();
    this.initializeThreeJS();
    this.setupEventListeners();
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
      
      this.trackingCanvas = document.getElementById('trackingCanvas');
      this.trackingCtx = this.trackingCanvas.getContext('2d');
      
      // Set canvas size to match video
      video.addEventListener('loadedmetadata', () => {
        this.trackingCanvas.width = video.videoWidth;
        this.trackingCanvas.height = video.videoHeight;
      });
      
      // Load BlazePose model
      this.detector = await poseDetection.createDetector(
        poseDetection.SupportedModels.BlazePose,
        { runtime: 'tfjs' }
      );
    } catch (error) {
      console.error('Error accessing camera:', error);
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
    
    startBtn.addEventListener('click', () => this.startScanning());
    stopBtn.addEventListener('click', () => this.stopScanning());
  }

  async startScanning() {
    this.isScanning = true;
    document.getElementById('startBtn').disabled = true;
    document.getElementById('stopBtn').disabled = false;
    this.scanFrame();
  }

  stopScanning() {
    this.isScanning = false;
    document.getElementById('startBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;
    this.generate3DModel();
  }

  async scanFrame() {
    if (!this.isScanning) return;

    const video = document.getElementById('video');
    
    // Detect features in current frame
    const poses = await this.detector.estimatePoses(video, {
      flipHorizontal: false
    });
    
    // Draw detected points
    this.trackingCtx.clearRect(0, 0, this.trackingCanvas.width, this.trackingCanvas.height);
    
    if (poses.length > 0) {
      const keypoints = poses[0].keypoints;
      
      this.trackingCtx.fillStyle = '#00ff00';
      keypoints.forEach(point => {
        if (point.score > 0.5) {
          this.points.push({
            x: point.x,
            y: point.y,
            z: point.z || 0
          });
          
          this.trackingCtx.beginPath();
          this.trackingCtx.arc(point.x, point.y, 4, 0, 2 * Math.PI);
          this.trackingCtx.fill();
        }
      });
      
      document.getElementById('pointCount').textContent = this.points.length;
    }
    
    requestAnimationFrame(() => this.scanFrame());
  }

  generate3DModel() {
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
      size: 0.1,
      color: 0x00ff00
    });
    
    const pointCloud = new THREE.Points(geometry, material);
    this.scene.add(pointCloud);
    
    // Try to create surfaces using convex hull
    const shape = new THREE.ConvexGeometry(
      this.points.map(p => new THREE.Vector3(p.x, p.y, p.z))
    );
    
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
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

// Initialize the scanner when the page loads
window.addEventListener('load', () => {
  new RoomScanner();
});
import express from 'express';
import mongoose from 'mongoose';
import 'dotenv/config';
import { v2 as cloudinary } from 'cloudinary';
// ----------------------
// Cloudinary Setup
// ----------------------
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ----------------------
// MongoDB Connection
// ----------------------
const MONGO_URI = process.env.MONGO_URI;
const PORT = process.env.PORT;

mongoose
  .connect(MONGO_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch((err) => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

// ----------------------
// Mongoose Schema
// ----------------------
const ReviewStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  PUBLISHED: 'PUBLISHED',
};

const videoPostSchema = new mongoose.Schema({
  title: { type: String, required: true },
  status: {
    type: String,
    enum: Object.values(ReviewStatus),
    default: ReviewStatus.PENDING,
  },
  cloudinaryPublicId: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  reviewedAt: { type: Date },
});

const VideoPost = mongoose.model('VideoPost', videoPostSchema);

// ----------------------
// Express Setup
// ----------------------
const app = express();
app.use(express.json());

// ----------------------
// ROUTES
// ----------------------

// Health Check
app.get('/', (req, res) => {
  res.json({ message: 'Server is running' });
});

// Get review stats
app.get('/api/posts/stats', async (req, res) => {
  try {
    const pending = await VideoPost.countDocuments({ status: ReviewStatus.PENDING });
    const accepted = await VideoPost.countDocuments({ status: ReviewStatus.ACCEPTED });
    const rejected = await VideoPost.countDocuments({ status: ReviewStatus.REJECTED });

    res.json({ pending, accepted, rejected });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get next 5 pending posts
app.get('/api/posts/pending', async (req, res) => {
  try {
    const posts = await VideoPost.find({ status: ReviewStatus.PENDING })
      .sort({ createdAt: 1 })
      .limit(5);

    res.json(posts);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/task/review', async (req, res) => {
  const { id, status } = req.body;

  if (!id || !status || !Object.values(ReviewStatus).includes(status)) {
    return res.status(400).json({ message: 'Invalid id or status' });
  }

  try {
    const post = await VideoPost.findById(id);
    if (!post) return res.status(404).json({ message: 'Post not found' });

    // delete after publish or reject
    if (status === ReviewStatus.REJECTED || status === ReviewStatus.PUBLISHED) {
      await cloudinary.uploader.destroy(post.cloudinaryPublicId, {
        resource_type: 'video',
      });

      await VideoPost.deleteOne({ _id: id });

      return res.json({
        message:
          status === ReviewStatus.REJECTED
            ? 'Post rejected & deleted.'
            : 'Post published & removed from queue.',
      });
    }

    // accept
    post.status = status;
    post.reviewedAt = new Date();
    await post.save();

    res.json({ message: 'Post accepted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// ----------------------
// Start Server
// ----------------------
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));

import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import {MongoClient, ObjectId} from 'mongodb';
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(express.json());
app.use(cors());

//Database Connection
const client = new MongoClient(`mongodb+srv://${process.env.DB_USERNAME}:${process.env.DB_PASSWORD}@cluster0.heogdso.mongodb.net/`);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const connectedClient = await connectToMongoDB();
const db = connectedClient.db('hireloop');
const usersCollection = db.collection('user');
const jobsCollection = db.collection('jobs');
const applicationsCollection = db.collection('applications');
const paymentsCollection = db.collection('payments');

app.get('/', (req, res) => {
    res.send('Hireloop server is running');
});

//users Related API
app.get('/users', async (req, res) => {
   const cursor = usersCollection.find({});
   const results = await cursor.toArray();
   res.send(results);
});

app.get('/users/:id/premium', async (req, res) => {
   const id = req.params.id;
   const query = {_id: new ObjectId(id)};
   const result = await usersCollection.findOne(query, {projection: { isPremiumUser: 1}});
   res.send(result);
});

app.patch('/users/:id/role', async (req,res) => {
   const id = req.params.id;
   const query = {_id: new ObjectId(id)};
   const updateDoc = {
      $set: {
         role: req.body.role,
      }
   };
   const result = await usersCollection.updateOne(query, updateDoc);
   res.send(result);
})

//jobs Related API

app.get('/jobs', async (req, res) => {

   const query = {};
   console.log(req.query);
  
   if(req.query.jobType){
      query.jobType = req.query.jobType;
   }
   if(req.query.remoteAllowed){
      query.remoteAllowed = req.query.remoteAllowed === 'true';
   }
   if(req.query.category){
      query.category = req.query.category;
   }
   if(req.query.recruiterId){
      query.recruiterId = req.query.recruiterId;
   }
    if (req.query.search) {
      query.$or = [
         { title: { $regex: req.query.search, $options: 'i' } },
         { company: { $regex: req.query.search, $options: 'i' } },
         { responsibilities: { $regex: req.query.search, $options: 'i' } },
         { qualifications: { $regex: req.query.search, $options: 'i' } }
      ];
   }

   const cursor = jobsCollection.find(query);
   const results = await cursor.toArray();
   res.send(results);
});

app.post('/jobs', async (req, res) => {
    const job = req.body;
    const result = await jobsCollection.insertOne(job);
    res.send(result);
});

app.delete('/jobs/:id', async (req, res) => {
    const id = req.params.id;
    const query = { _id: new ObjectId(id)}
    const result = await jobsCollection.deleteOne(query);
    res.send(result);
})

// job details API
app.get('/jobs/:id', async (req, res) => {
    const id = req.params.id;
    const query = { _id: new ObjectId(id) };
    const result = await jobsCollection.findOne(query);
    res.send(result);
});

//applications Related API
app.post('/applications', async (req, res) => {
      const application = req.body;
      const result = await applicationsCollection.insertOne(application);
      res.send(result);
});

app.get('/applications', async (req, res) => {

   const query = {};
   if(req.query.applicantId){
      query.userId = req.query.applicantId;
   }
   if(req.query.jobId){
      query.jobId = req.query.jobId;
   }
   
    const cursor = applicationsCollection.find(query);
    const results = await cursor.toArray();
    res.send(results);
});

app.get('/applications/count', async (req, res) => {

   const query = {};
   if(req.query.applicantId){
      query.userId = req.query.applicantId;
   }
   
    const result = await applicationsCollection.countDocuments(query);
    res.send({ count: result });
});

app.patch('/applications/:id', async (req, res) => {
 const id = req.params.id;
 const query = { _id: new ObjectId(id) };
   const updateDoc = {
      $set: {
         status: req.body.status,
      } 
   };
   const result = await applicationsCollection.updateOne(query, updateDoc);
   res.send(result);
});

//payments Related API
app.post('/payments/checkout-verify', async (req, res) => {
   const { sessionId } = req.body;
   if(!sessionId){
      return res.status(400).send({ success: false, message: 'Session ID is required' });
   }
   const {
    status,
    payment_status,
    customer_email,
    metadata,
    payment_intent,
   } = await stripe.checkout.sessions.retrieve(sessionId);
   
   //1. is used new session
   //2. CHeck is the session id for the currently logged in user
   //3. insert sessionId into the payment Collection
   //4. update user info as premium user

   if(status === 'complete' && payment_status === 'paid'){

      const sessionQuery = { sessionId };
      const existingSession = await paymentsCollection.findOne(sessionQuery);
      if(existingSession){
         return res.send({ success: false, message: 'Session ID already used' });
      }

      const payment  ={
         sessionId,
         status,
         payment_status,
         customer_email,
         userId: metadata.userId,
         payment_date: new Date(),
         payment_intent,
      }
      
      const result = await paymentsCollection.insertOne(payment);

      //update the user table as premium user
      const query = { _id: new ObjectId(metadata.userId) };
      const updateDoc = {
         $set: {
            isPremiumUser: true,
         }
      };
      const updateResult = await usersCollection.updateOne(query, updateDoc);
      
      res.send({ success: true, result, updateResult });
      return;
   }
   return res.send({ success: false, message: 'Payment not verified' });
});
app.listen(port, () => {
    console.log(`Hireloop is running on port ${port}`);
});
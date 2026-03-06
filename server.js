const express = require('express');
const {Pool} = require('pg');
const cors = require('cors');
const bodyParser = require('body-parser');
const http = require('http');
const {Server} = require('socket.io');

const app = express();
app.use(cors())
app.use(bodyParser.json())

const server = http.createServer(app);
const io = new Server(server,{
  cors:{
    origin:'*'
  }
})

const pool = new Pool({
  user:'postgres',
  host:'localhost',
  database:'myapp',
  password:'',
  port:'5432'
})

app.get('/users', async (req, res) => {
  try{
    const result = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching users:', err);
    res.status(500).send(err.message);
  }
})

app.post('/users', async (req, res) =>{
  const {userName, email} = req.body;
  if(!userName || !email) return res.status(400).send('Username and email are required')
  try{
const result = await pool.query(
  'INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *',
  [userName, email]
);
res.json(result.rows[0]);
  }catch(err){
    console.error('Error',err);
    res.status(500).send(err.message)
  }
})